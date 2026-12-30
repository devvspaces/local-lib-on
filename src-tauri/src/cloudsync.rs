//! Multi-device sync through a shared folder, WebDAV, Dropbox or OneDrive.
//! Each device writes its synced state to `sync/devices/<device_id>/state.json`. Since v2 that state carries a
//! CRDT mirror (crdt.rs): every field has a hybrid-logical-clock time, merges take the later write per field,
//! and devices that have seen the same edits hold the same library whatever order they synced in. The file also
//! keeps the v1 lists (rows with `updated_at`, tombstones) so older versions of the app can still read it.
//! Rows use global keys (book uid, annotation/note/card uuids, collection uid) — never local ids or file paths.
use crate::db::Db;
use crate::error::AppResult;
use crate::storage::{Store, Target};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use crate::crdt;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::Path;

#[derive(Debug, Serialize, Deserialize, Default)]
pub struct State {
    pub device_id: String,
    pub device_name: String,
    pub exported_at: String,
    pub books: Vec<Value>,
    pub collections: Vec<Value>,
    pub annotations: Vec<Value>,
    pub bookmarks: Vec<Value>,
    pub notes: Vec<Value>,
    pub progress: Vec<Value>,
    pub cards: Vec<Value>,
    pub reviews: Vec<Value>,
    pub tombstones: Vec<Value>,
    #[serde(default)]
    pub plans: Vec<Value>,
    /// Sync v2: 2 when the file carries `crdt`, this device's mirror (see crdt.rs). Older apps ignore both.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub format: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub clock: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crdt: Option<crdt::Mirror>,
}

#[derive(Debug, Serialize, Deserialize, Default, Clone)]
pub struct SyncReport {
    pub pulled_devices: usize,
    /// Local ids of books whose synced rows changed (open readers reload), and which tables changed.
    #[serde(default)]
    pub book_ids: Vec<i64>,
    #[serde(default)]
    pub tables: Vec<String>,
    pub applied: usize,
    pub deleted: usize,
    pub conflicts: usize,
    pub files_up: usize,
    pub files_down: usize,
    pub at: String,
    pub error: Option<String>,
}

fn now() -> String { chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true) }

pub fn device_id(c: &Connection) -> AppResult<String> {
    if let Some(id) = c.query_row("SELECT value FROM kv WHERE key = 'device_id'", [], |r| r.get::<_, String>(0)).optional()? {
        return Ok(id);
    }
    let id = uuid::Uuid::new_v4().simple().to_string()[..12].to_string();
    c.execute("INSERT INTO kv (key, value) VALUES ('device_id', ?)", [&id])?;
    Ok(id)
}

/// Rows of an arbitrary SELECT as JSON objects (column name → value).
fn rows(c: &Connection, sql: &str) -> AppResult<Vec<Value>> {
    let mut st = c.prepare(sql)?;
    let names: Vec<String> = st.column_names().iter().map(|s| s.to_string()).collect();
    let out = st
        .query_map([], |r| {
            let mut m = serde_json::Map::new();
            for (i, n) in names.iter().enumerate() {
                let v = match r.get_ref(i)? {
                    rusqlite::types::ValueRef::Null => Value::Null,
                    rusqlite::types::ValueRef::Integer(x) => Value::from(x),
                    rusqlite::types::ValueRef::Real(x) => Value::from(x),
                    rusqlite::types::ValueRef::Text(t) => Value::from(String::from_utf8_lossy(t).to_string()),
                    rusqlite::types::ValueRef::Blob(_) => Value::Null,
                };
                m.insert(n.clone(), v);
            }
            Ok(Value::Object(m))
        })?
        .collect::<Result<_, _>>()?;
    Ok(out)
}

pub fn export(c: &Connection, device_name: &str) -> AppResult<State> {
    let books = rows(c, "SELECT b.uid, b.title, b.subtitle, b.authors, b.year, b.language, b.publisher, b.isbn, b.doi, b.series, b.series_index,
        b.description, b.edition, b.place, b.num_pages, b.item_type, b.short_title, b.metadata_source, b.rating, b.status, b.favorite, b.added_at, b.updated_at,
        (SELECT json_group_array(json_object('hash', f.hash, 'format', f.format, 'name', replace(f.path, rtrim(f.path, replace(f.path, '/', '')), ''), 'size', f.size)) FROM files f WHERE f.book_id = b.id AND f.hash IS NOT NULL) AS files,
        (SELECT json_group_array(json_object('name', t.name, 'color', t.color)) FROM tags t JOIN book_tags bt ON bt.tag_id = t.id WHERE bt.book_id = b.id) AS tags,
        (SELECT json_group_array(c.uid) FROM collections c JOIN book_collections bc ON bc.collection_id = c.id WHERE bc.book_id = b.id) AS collections
        FROM books b")?;
    Ok(State {
        device_id: device_id(c)?,
        device_name: device_name.into(),
        exported_at: now(),
        books,
        collections: rows(c, "SELECT c.uid, c.name, c.sort, p.uid AS parent_uid, c.updated_at FROM collections c LEFT JOIN collections p ON p.id = c.parent_id")?,
        annotations: rows(c, "SELECT a.id, b.uid AS book_uid, a.kind, a.color, a.anchor, a.page_label, a.text, a.comment, a.tags, a.style, a.created_at, a.updated_at FROM annotations a JOIN books b ON b.id = a.book_id")?,
        bookmarks: rows(c, "SELECT m.id, b.uid AS book_uid, m.locator, m.label, m.created_at, m.updated_at FROM bookmarks m JOIN books b ON b.id = m.book_id")?,
        notes: rows(c, "SELECT n.id, b.uid AS book_uid, n.title, n.body, n.created_at, n.updated_at FROM notes n LEFT JOIN books b ON b.id = n.book_id")?,
        progress: rows(c, "SELECT b.uid AS book_uid, p.locator, p.percent, p.settings, p.updated_at FROM progress p JOIN books b ON b.id = p.book_id")?,
        cards: rows(c, "SELECT k.id, b.uid AS book_uid, k.annotation_id, k.front, k.back, k.fsrs, k.due, k.is_new, k.suspended, k.kind, k.media, k.created_at, k.updated_at FROM cards k LEFT JOIN books b ON b.id = k.book_id")?,
        reviews: rows(c, "SELECT card_id, rating, reviewed_at, seconds FROM reviews")?,
        tombstones: rows(c, "SELECT tbl, key, deleted_at FROM tombstones")?,
        plans: export_plans(c)?,
        ..Default::default()
    })
}

fn s(v: &Value, k: &str) -> Option<String> { v[k].as_str().map(String::from) }

fn kv_get(c: &Connection, key: &str) -> AppResult<Option<String>> {
    Ok(c.query_row("SELECT value FROM kv WHERE key = ?", [key], |r| r.get::<_, String>(0)).optional()?)
}
fn kv_put(c: &Connection, key: &str, value: &str) -> AppResult<()> {
    c.execute("INSERT INTO kv (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value", params![key, value])?;
    Ok(())
}

/// Rewrite `[<n>:` citations (n a local book id in assistant answers) with `f`, e.g. to `[@<uid>:` and back.
fn map_cites(text: &str, re: &regex::Regex, f: &dyn Fn(&str) -> Option<String>) -> String {
    re.replace_all(text, |c: &regex::Captures| match f(&c[1]) { Some(x) => format!("[{x}:"), None => c[0].to_string() }).into_owned()
}

/// Rewrite the book references inside saved assistant turns (`sources[].book_id`, answer citations).
fn map_turns(turns: &mut Value, from: &str, to: &str, re: &regex::Regex, f: &dyn Fn(&Value) -> Option<Value>) {
    let Some(list) = turns.as_array_mut() else { return };
    for t in list {
        if let Some(srcs) = t.get_mut("sources").and_then(|x| x.as_array_mut()) {
            for src in srcs {
                if let Some(o) = src.as_object_mut() { if let Some(id) = o.get(from).cloned() { if let Some(n) = f(&id) { o.remove(from); o.insert(to.into(), n); } } }
            }
        }
        if let Some(a) = t.get("answer").and_then(|x| x.as_str()) {
            let mapped = map_cites(a, re, &|m: &str| {
                let id = if from == "book_id" { m.parse::<i64>().ok().map(Value::from) } else { m.strip_prefix('@').map(Value::from) };
                id.and_then(|i| f(&i)).map(|v| match v { Value::String(u) => format!("@{u}"), other => other.to_string() })
            });
            t["answer"] = Value::from(mapped);
        }
    }
}

fn cover_stamp(path: &str) -> Option<String> {
    let m = std::fs::metadata(path).ok()?;
    let t = m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
    Some(format!("{t}:{}", m.len()))
}

/// The cover's content hash, cached by file mtime and size. A cover still downloading reports the hash it will have.
fn cover_hash(c: &Connection, id: i64, path: &str) -> AppResult<Option<String>> {
    let Some(stamp) = cover_stamp(path) else { return Ok(None) };
    let key = format!("cover_hash:{id}");
    if let Some((st, h)) = kv_get(c, &key)?.as_deref().and_then(|v| v.rsplit_once('|')) {
        if st == stamp { return Ok(Some(h.to_string())); }
    }
    let Ok(bytes) = std::fs::read(path) else { return Ok(None) };
    let h = blake3::hash(&bytes).to_hex().to_string();
    kv_put(c, &key, &format!("{stamp}|{h}"))?;
    Ok(Some(h))
}

/// This device's library as sync rows, keyed per table (what `stamp` compares against the mirror).
pub fn live(c: &Connection) -> AppResult<crdt::Live> {
    let st = export(c, "")?;
    let mut live = crdt::Live::new();
    let lists: [(&str, &Vec<Value>); 9] = [("books", &st.books), ("collections", &st.collections), ("annotations", &st.annotations), ("bookmarks", &st.bookmarks),
        ("notes", &st.notes), ("progress", &st.progress), ("cards", &st.cards), ("plans", &st.plans), ("reviews", &st.reviews)];
    for (t, rows) in lists {
        let tbl = live.entry(t.to_string()).or_default();
        for r in rows {
            let Some(o) = r.as_object() else { continue };
            if let Some(k) = crdt::key_of(t, o) { tbl.insert(k, o.clone()); }
        }
    }
    // Covers, by content hash.
    let covers: Vec<(i64, String, Option<String>)> = c.prepare("SELECT id, uid, cover_path FROM books")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<_, _>>()?;
    let books = live.entry("books".into()).or_default();
    for (id, uid, path) in covers {
        let Some(path) = path else { continue };
        if let (Some(h), Some(b)) = (cover_hash(c, id, &path)?, books.get_mut(&uid)) { b.insert("cover".into(), Value::from(h)); }
    }
    // Research chats (assistant_chat:<book id> in kv), without the provider history.
    let re = regex::Regex::new(r"\[(\d+):").unwrap();
    let uid_of = |id: &Value| id.as_i64().and_then(|i| c.query_row("SELECT uid FROM books WHERE id = ?", [i], |r| r.get::<_, String>(0)).ok()).map(Value::from);
    let chats: Vec<(String, String)> = c.prepare("SELECT key, value FROM kv WHERE key LIKE 'assistant_chat:%' AND value != ''")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?;
    let tbl = live.entry("chats".into()).or_default();
    for (key, raw) in chats {
        let Ok(id) = key["assistant_chat:".len()..].parse::<i64>() else { continue };
        let Some(Value::String(uid)) = uid_of(&Value::from(id)) else { continue };
        let Ok(v) = serde_json::from_str::<Value>(&raw) else { continue };
        let mut turns = v["turns"].clone();
        if !turns.as_array().is_some_and(|t| !t.is_empty()) { continue; }
        map_turns(&mut turns, "book_id", "book_uid", &re, &uid_of);
        let mut row = serde_json::Map::new();
        row.insert("book_uid".into(), Value::from(uid.clone()));
        row.insert("turns".into(), Value::from(turns.to_string()));
        row.insert("mode".into(), v["mode"].clone());
        row.insert("scope".into(), v["scope"].clone());
        tbl.insert(uid, row);
    }
    Ok(live)
}

/// Map `book_id` inside study-plan day/settings JSON between local ids and global book uids. An id that doesn't
/// map stays under its old key, so a plan naming a book this device lacks round-trips unchanged.
fn map_plan_books(v: &mut Value, f: &dyn Fn(&Value) -> Option<Value>, from: &str, to: &str) {
    match v {
        Value::Array(a) => a.iter_mut().for_each(|x| map_plan_books(x, f, from, to)),
        Value::Object(o) => {
            if let Some(id) = o.remove(from) { match f(&id) { Some(n) => { o.insert(to.into(), n); } None => { o.insert(from.into(), id); } } }
            for (_, x) in o.iter_mut() { map_plan_books(x, f, from, to); }
        }
        _ => {}
    }
}

fn export_plans(c: &Connection) -> AppResult<Vec<Value>> {
    let mut out = rows(c, "SELECT id, title, settings, days, active, created_at, updated_at FROM study_plans")?;
    let uid_of = |id: &Value| id.as_i64().and_then(|i| c.query_row("SELECT uid FROM books WHERE id = ?", [i], |r| r.get::<_, String>(0)).ok()).map(Value::from);
    for p in &mut out {
        for k in ["settings", "days"] {
            let mut j: Value = serde_json::from_str(p[k].as_str().unwrap_or("null")).unwrap_or(Value::Null);
            map_plan_books(&mut j, &uid_of, "book_id", "book_uid");
            p[k] = Value::from(j.to_string());
        }
    }
    Ok(out)
}

/// What a projection did, for the report and the open readers.
#[derive(Default)]
pub struct Projected {
    pub applied: usize,
    pub deleted: usize,
    /// "table|key" rows the mirror shows but this device can't hold yet (their book is missing).
    pub unprojected: BTreeSet<String>,
    /// Local ids of books whose rows (annotations, notes, progress…) changed.
    pub book_ids: BTreeSet<i64>,
    pub tables: BTreeSet<String>,
}

const ORDER: [&str; 10] = ["collections", "books", "annotations", "bookmarks", "notes", "progress", "cards", "plans", "reviews", "chats"];

/// Write mirror rows into SQLite: the visible ones upserted with every synced column, the deleted ones removed.
/// Every column that `live` reads must be written here, or the next stamp would see a difference and echo it.
pub fn project(c: &mut Connection, m: &crdt::Mirror, only: Option<&BTreeSet<String>>) -> AppResult<Projected> {
    let tx = c.transaction()?;
    let mut out = Projected::default();
    let book_id = |tx: &Connection, uid: &str| -> rusqlite::Result<Option<i64>> { tx.query_row("SELECT id FROM books WHERE uid = ?", [uid], |r| r.get(0)).optional() };
    let re = regex::Regex::new(r"\[(@[A-Za-z0-9_-]+):").unwrap();
    let mut parents: Vec<(String, Option<String>)> = vec![];
    for t in ORDER {
        let Some(table) = m.get(t) else { continue };
        let keys: Vec<&String> = match only {
            Some(set) => table.keys().filter(|k| set.contains(&format!("{t}|{k}"))).collect(),
            None => table.keys().collect(),
        };
        for key in keys {
            let r = &table[key];
            let row = if crdt::visible(r) { Some(Value::Object(crdt::assemble(t, key, &r.d))) } else { None };
            let upd = crdt::clock_iso(&crdt::max_clock(r));
            let ok = match (t, &row) {
                ("collections", None) => { out.deleted += tx.execute("DELETE FROM collections WHERE uid = ?", [key])?; true }
                ("collections", Some(col)) => {
                    tx.execute("INSERT INTO collections (uid, name, sort, updated_at) VALUES (?1, ?2, ?3, ?4)
                        ON CONFLICT(uid) DO UPDATE SET name = excluded.name, sort = excluded.sort, updated_at = excluded.updated_at",
                        params![key, s(col, "name").unwrap_or_default(), col["sort"].as_i64().unwrap_or(0), upd])?;
                    parents.push((key.clone(), s(col, "parent_uid")));
                    true
                }
                ("books", None) => {
                    if let Some(id) = book_id(&tx, key)? { out.book_ids.insert(id); }
                    out.deleted += tx.execute("DELETE FROM books WHERE uid = ?", [key])?;
                    true
                }
                ("books", Some(b)) => {
                    let id = match book_id(&tx, key)? {
                        Some(id) => id,
                        None => {
                            tx.execute("INSERT INTO books (uid, title) VALUES (?, ?)", params![key, s(b, "title").unwrap_or_default()])?;
                            let id = tx.last_insert_rowid();
                            tx.execute("INSERT OR IGNORE INTO kv (key, value) VALUES ('enriched:' || ?, '1')", [id])?;
                            id
                        }
                    };
                    tx.execute(
                        "UPDATE books SET title=?2, subtitle=?3, authors=?4, year=?5, language=?6, publisher=?7, isbn=?8, doi=?9, series=?10, series_index=?11,
                           description=?12, edition=?13, place=?14, num_pages=?15, item_type=COALESCE(?16,'book'), short_title=?17, metadata_source=?18, rating=?19,
                           status=COALESCE(?20,'unread'), favorite=COALESCE(?21,0), added_at=COALESCE(?22, added_at) WHERE id=?1",
                        params![id, s(b, "title").unwrap_or_default(), s(b, "subtitle"), s(b, "authors").unwrap_or_else(|| "[]".into()), b["year"].as_i64(), s(b, "language"), s(b, "publisher"),
                            s(b, "isbn"), s(b, "doi"), s(b, "series"), b["series_index"].as_f64(), s(b, "description"), s(b, "edition"), s(b, "place"), b["num_pages"].as_i64(),
                            s(b, "item_type"), s(b, "short_title"), s(b, "metadata_source"), b["rating"].as_i64(), s(b, "status"), b["favorite"].as_i64(), s(b, "added_at")],
                    )?;
                    tx.execute("DELETE FROM book_tags WHERE book_id = ?", [id])?;
                    for tag in serde_json::from_str::<Vec<Value>>(b["tags"].as_str().unwrap_or("[]")).unwrap_or_default() {
                        let Some(name) = s(&tag, "name") else { continue };
                        // The synced color wins; a tag without one keeps this device's.
                        tx.execute("INSERT INTO tags (name, color) VALUES (?1, ?2) ON CONFLICT(name) DO UPDATE SET color = COALESCE(excluded.color, tags.color)", params![name, s(&tag, "color")])?;
                        tx.execute("INSERT OR IGNORE INTO book_tags (book_id, tag_id) SELECT ?, id FROM tags WHERE name = ?", params![id, name])?;
                    }
                    tx.execute("DELETE FROM book_collections WHERE book_id = ?", [id])?;
                    for cu in serde_json::from_str::<Vec<String>>(b["collections"].as_str().unwrap_or("[]")).unwrap_or_default() {
                        tx.execute("INSERT OR IGNORE INTO book_collections (book_id, collection_id) SELECT ?, id FROM collections WHERE uid = ?", params![id, cu])?;
                    }
                    tx.execute("UPDATE books SET updated_at = ? WHERE id = ?", params![upd, id])?;
                    // Files other devices hold (for downloading), and a cover to fetch when ours differs.
                    if let Some(files) = b["files"].as_str().filter(|f| *f != "[]") { kv_put(&tx, &format!("remote_files:{key}"), files)?; }
                    if let Some(h) = s(b, "cover") {
                        let path: Option<String> = tx.query_row("SELECT cover_path FROM books WHERE id = ?", [id], |r| r.get(0))?;
                        let have = match &path { Some(p) => cover_hash(&tx, id, p)?, None => None };
                        if have.as_deref() != Some(h.as_str()) {
                            kv_put(&tx, &format!("cover_want:{id}"), &h)?;
                            // Until it arrives, report the synced cover so this device doesn't re-assert its old one.
                            if let Some(st) = path.as_deref().and_then(cover_stamp) { kv_put(&tx, &format!("cover_hash:{id}"), &format!("{st}|{h}"))?; }
                        }
                    }
                    out.book_ids.insert(id);
                    true
                }
                ("annotations" | "bookmarks" | "notes" | "cards", None) => {
                    let tbl = t;
                    if let Some(id) = tx.query_row(&format!("SELECT book_id FROM {tbl} WHERE id = ?"), [key], |r| r.get::<_, Option<i64>>(0)).optional()?.flatten() { out.book_ids.insert(id); }
                    out.deleted += tx.execute(&format!("DELETE FROM {tbl} WHERE id = ?"), [key])?;
                    true
                }
                ("annotations", Some(a)) => match s(a, "book_uid").map(|u| book_id(&tx, &u)).transpose()?.flatten() {
                    None => false,
                    Some(bid) => {
                        tx.execute(
                            "INSERT INTO annotations (id, book_id, kind, color, anchor, page_label, text, comment, tags, style, created_at, updated_at)
                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, COALESCE(?9,'[]'), ?10, COALESCE(?11, strftime('%Y-%m-%dT%H:%M:%fZ','now')), ?12)
                             ON CONFLICT(id) DO UPDATE SET book_id=excluded.book_id, kind=excluded.kind, color=excluded.color, anchor=excluded.anchor, page_label=excluded.page_label,
                               text=excluded.text, comment=excluded.comment, tags=excluded.tags, style=excluded.style, created_at=excluded.created_at, updated_at=excluded.updated_at",
                            params![key, bid, s(a, "kind").unwrap_or_else(|| "highlight".into()), s(a, "color"), s(a, "anchor").unwrap_or_else(|| "{}".into()), s(a, "page_label"), s(a, "text"), s(a, "comment"), s(a, "tags"), s(a, "style"), s(a, "created_at"), upd],
                        )?;
                        out.book_ids.insert(bid);
                        true
                    }
                },
                ("bookmarks", Some(bm)) => match s(bm, "book_uid").map(|u| book_id(&tx, &u)).transpose()?.flatten() {
                    None => false,
                    Some(bid) => {
                        tx.execute(
                            "INSERT INTO bookmarks (id, book_id, locator, label, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, COALESCE(?5, strftime('%Y-%m-%dT%H:%M:%fZ','now')), ?6)
                             ON CONFLICT(id) DO UPDATE SET book_id=excluded.book_id, locator=excluded.locator, label=excluded.label, created_at=excluded.created_at",
                            params![key, bid, s(bm, "locator").unwrap_or_else(|| "{}".into()), s(bm, "label"), s(bm, "created_at"), upd],
                        )?;
                        tx.execute("UPDATE bookmarks SET updated_at = ? WHERE id = ?", params![upd, key])?;
                        out.book_ids.insert(bid);
                        true
                    }
                },
                ("notes", Some(n)) => {
                    let bid = match s(n, "book_uid") { Some(u) => match book_id(&tx, &u)? { Some(b) => Some(Some(b)), None => None }, None => Some(None) };
                    match bid {
                        None => false,
                        Some(bid) => {
                            tx.execute(
                                "INSERT INTO notes (id, book_id, title, body, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, COALESCE(?5, strftime('%Y-%m-%dT%H:%M:%fZ','now')), ?6)
                                 ON CONFLICT(id) DO UPDATE SET book_id=excluded.book_id, title=excluded.title, body=excluded.body, created_at=excluded.created_at, updated_at=excluded.updated_at",
                                params![key, bid, s(n, "title").unwrap_or_default(), s(n, "body").unwrap_or_default(), s(n, "created_at"), upd],
                            )?;
                            if let Some(b) = bid { out.book_ids.insert(b); }
                            true
                        }
                    }
                }
                ("progress", row) => match book_id(&tx, key)? {
                    None => row.is_none(),
                    Some(bid) => {
                        match row {
                            None => { out.deleted += tx.execute("DELETE FROM progress WHERE book_id = ?", [bid])?; }
                            Some(p) => {
                                tx.execute(
                                    "INSERT INTO progress (book_id, locator, percent, settings, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
                                     ON CONFLICT(book_id) DO UPDATE SET locator=excluded.locator, percent=excluded.percent, settings=excluded.settings, updated_at=excluded.updated_at",
                                    params![bid, s(p, "locator"), p["percent"].as_f64().unwrap_or(0.0), s(p, "settings"), upd],
                                )?;
                            }
                        }
                        out.book_ids.insert(bid);
                        true
                    }
                },
                ("cards", Some(k)) => {
                    let bid = match s(k, "book_uid") { Some(u) => book_id(&tx, &u)?, None => None };
                    let ann = s(k, "annotation_id").filter(|a| tx.query_row("SELECT 1 FROM annotations WHERE id = ?", [a], |_| Ok(())).optional().ok().flatten().is_some());
                    tx.execute(
                        "INSERT INTO cards (id, book_id, annotation_id, front, back, fsrs, due, is_new, suspended, created_at, updated_at, kind, media)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, COALESCE(?10, strftime('%Y-%m-%dT%H:%M:%fZ','now')), ?11, ?12, ?13)
                         ON CONFLICT(id) DO UPDATE SET book_id=excluded.book_id, annotation_id=excluded.annotation_id, front=excluded.front, back=excluded.back, fsrs=excluded.fsrs, due=excluded.due,
                           is_new=excluded.is_new, suspended=excluded.suspended, created_at=excluded.created_at, updated_at=excluded.updated_at, kind=excluded.kind, media=excluded.media",
                        params![key, bid, ann, s(k, "front").unwrap_or_default(), s(k, "back").unwrap_or_default(), s(k, "fsrs").unwrap_or_else(|| "{}".into()), s(k, "due"),
                            k["is_new"].as_i64().unwrap_or(1), k["suspended"].as_i64().unwrap_or(0), s(k, "created_at"), upd, s(k, "kind").unwrap_or_else(|| "basic".into()), s(k, "media")],
                    )?;
                    true
                }
                ("plans", None) => { out.deleted += tx.execute("DELETE FROM study_plans WHERE id = ?", [key])?; true }
                ("plans", Some(p)) => {
                    let id_of = |u: &Value| u.as_str().and_then(|u| tx.query_row("SELECT id FROM books WHERE uid = ?", [u], |r| r.get::<_, i64>(0)).ok()).map(Value::from);
                    let conv = |k: &str, dflt: &str| { let mut j: Value = serde_json::from_str(p[k].as_str().unwrap_or(dflt)).unwrap_or(Value::Null); map_plan_books(&mut j, &id_of, "book_uid", "book_id"); j.to_string() };
                    tx.execute(
                        "INSERT INTO study_plans (id, title, settings, days, active, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, COALESCE(?6, strftime('%Y-%m-%dT%H:%M:%fZ','now')), ?7)
                         ON CONFLICT(id) DO UPDATE SET title=excluded.title, settings=excluded.settings, days=excluded.days, active=excluded.active, created_at=excluded.created_at, updated_at=excluded.updated_at",
                        params![key, s(p, "title").unwrap_or_default(), conv("settings", "{}"), conv("days", "[]"), p["active"].as_i64().unwrap_or(1), s(p, "created_at"), upd],
                    )?;
                    true
                }
                ("reviews", row) => {
                    let Some((card, at)) = key.rsplit_once('|') else { continue };
                    match row {
                        None => { tx.execute("DELETE FROM reviews WHERE card_id = ? AND reviewed_at = ?", params![card, at])?; true }
                        Some(r) => {
                            let card_ok: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM cards WHERE id = ?)", [card], |x| x.get(0))?;
                            if card_ok {
                                let n = tx.execute("UPDATE reviews SET rating = ?3, seconds = ?4 WHERE card_id = ?1 AND reviewed_at = ?2", params![card, at, r["rating"].as_i64().unwrap_or(3), r["seconds"].as_i64()])?;
                                if n == 0 { tx.execute("INSERT INTO reviews (card_id, rating, reviewed_at, seconds) VALUES (?, ?, ?, ?)", params![card, r["rating"].as_i64().unwrap_or(3), at, r["seconds"].as_i64()])?; }
                            }
                            card_ok
                        }
                    }
                }
                ("chats", row) => match book_id(&tx, key)? {
                    None => row.is_none(),
                    Some(bid) => {
                        let k = format!("assistant_chat:{bid}");
                        match row {
                            None => kv_put(&tx, &k, "")?,
                            Some(ch) => {
                                let id_of = |u: &Value| u.as_str().and_then(|u| tx.query_row("SELECT id FROM books WHERE uid = ?", [u], |r| r.get::<_, i64>(0)).ok()).map(Value::from);
                                let mut turns: Value = serde_json::from_str(ch["turns"].as_str().unwrap_or("[]")).unwrap_or(Value::Array(vec![]));
                                map_turns(&mut turns, "book_uid", "book_id", &re, &id_of);
                                // Keep this device's provider history when it has one: it can't be synced (and needn't be).
                                let prev: Value = kv_get(&tx, &k)?.and_then(|r| serde_json::from_str(&r).ok()).unwrap_or(Value::Null);
                                let history = prev.get("history").filter(|h| !h.is_null()).cloned().unwrap_or(serde_json::json!({ "provider": "", "messages": [] }));
                                kv_put(&tx, &k, &serde_json::json!({ "v": 1, "turns": turns, "history": history, "scope": ch["scope"], "mode": ch["mode"] }).to_string())?;
                            }
                        }
                        out.book_ids.insert(bid);
                        true
                    }
                },
                _ => true,
            };
            if ok {
                if row.is_some() { out.applied += 1; }
                out.tables.insert(t.to_string());
            } else {
                out.unprojected.insert(format!("{t}|{key}"));
            }
        }
        // Parents once every collection exists.
        for (uid, parent) in parents.drain(..) {
            tx.execute("UPDATE collections SET parent_id = (SELECT id FROM collections WHERE uid = ?1) WHERE uid = ?2", params![parent, uid])?;
        }
    }
    tx.commit()?;
    Ok(out)
}

/// Load the mirror and the canonical text of each row (to write back only what changed).
fn load_mirror(c: &Connection) -> AppResult<(crdt::Mirror, HashMap<(String, String), String>)> {
    let mut m = crdt::empty_mirror();
    let mut snap = HashMap::new();
    let mut st = c.prepare("SELECT tbl, key, row FROM sync_mirror")?;
    let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)))?;
    for row in rows {
        let (t, k, raw) = row?;
        let Ok(r) = serde_json::from_str::<crdt::MRow>(&raw) else { continue };
        snap.insert((t.clone(), k.clone()), raw);
        m.entry(t).or_default().insert(k, r);
    }
    Ok((m, snap))
}

fn save_mirror(c: &mut Connection, m: &crdt::Mirror, snap: &HashMap<(String, String), String>) -> AppResult<usize> {
    let tx = c.transaction()?;
    let mut n = 0;
    for (t, table) in m {
        for (k, r) in table {
            let raw = serde_json::to_string(r)?;
            if snap.get(&(t.clone(), k.clone())) == Some(&raw) { continue; }
            tx.execute("INSERT INTO sync_mirror (tbl, key, row) VALUES (?1, ?2, ?3) ON CONFLICT(tbl, key) DO UPDATE SET row = excluded.row", params![t, k, raw])?;
            n += 1;
        }
    }
    // Rows renamed away (a book's uid changed to the canonical one).
    for (t, k) in snap.keys() {
        if !m.get(t).is_some_and(|tb| tb.contains_key(k)) { tx.execute("DELETE FROM sync_mirror WHERE tbl = ? AND key = ?", params![t, k])?; }
    }
    tx.commit()?;
    Ok(n)
}

/// Before projecting, give local books that merged into another uid (same file) their canonical uid.
fn rename_books(c: &Connection, renamed: &BTreeMap<String, String>) -> AppResult<()> {
    for (from, to) in renamed {
        let Some(old) = c.query_row("SELECT id FROM books WHERE uid = ?", [from], |r| r.get::<_, i64>(0)).optional()? else { continue };
        match c.query_row("SELECT id FROM books WHERE uid = ?", [to], |r| r.get::<_, i64>(0)).optional()? {
            None => { c.execute("UPDATE books SET uid = ? WHERE id = ?", params![to, old])?; }
            Some(new) => {
                // Both exist here: keep the canonical one, move the files, let the projection re-home the rest.
                c.execute("UPDATE OR IGNORE files SET book_id = ? WHERE book_id = ?", params![new, old])?;
                for t in ["annotations", "bookmarks", "notes", "cards"] { c.execute(&format!("UPDATE {t} SET book_id = ?1 WHERE book_id = ?2"), params![new, old])?; }
                c.execute("DELETE FROM books WHERE id = ?", [old])?;
            }
        }
    }
    Ok(())
}

/// One local step of sync: stamp this device's edits, merge other devices' states, write the result into SQLite.
/// Runs under one connection lock, so no edit can slip in between reading the library and writing it.
pub fn sync_local(c: &mut Connection, me: &str, remotes: &[Value], report: &mut SyncReport) -> AppResult<(crdt::Mirror, String, Projected)> {
    let (mut m, snap) = load_mirror(c)?;
    let migrating = snap.is_empty();
    let mut hlc = crdt::Hlc::new(me, kv_get(c, "hlc")?.as_deref());
    for r in remotes { if let Some(cm) = remote_mirror(r) { crdt::observe_all(&cm, &mut hlc); } }
    let unprojected: BTreeSet<String> = kv_get(c, "sync_unprojected")?.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
    let live = live(c)?;
    let keep = |t: &str, k: &str| unprojected.contains(&format!("{t}|{k}"));
    crdt::stamp(&mut m, &live, &mut || hlc.tick(), me, &crdt::StampOptions { migrating, keep: Some(&keep) });
    if migrating {
        // Deletions this device recorded under v1 still apply.
        let tombs = rows(c, "SELECT tbl, key, deleted_at FROM tombstones")?;
        crdt::merge_mirror(&mut m, &crdt::from_v1(me, &[], &tombs));
    }
    let mut changed: BTreeSet<String> = unprojected.clone();
    let mut renamed = BTreeMap::new();
    for r in remotes {
        let Some(cm) = remote_mirror(r) else { continue };
        let res = crdt::merge_mirror(&mut m, &cm);
        report.conflicts += res.conflicts;
        changed.extend(res.changed);
        renamed.extend(res.renamed);
    }
    if !renamed.is_empty() { rename_books(c, &renamed)?; }
    let proj = project(c, &m, if renamed.is_empty() { Some(&changed) } else { None })?;
    report.applied += proj.applied;
    report.deleted += proj.deleted;
    kv_put(c, "sync_unprojected", &serde_json::to_string(&proj.unprojected)?)?;
    // Publish under a clock that moved whenever the mirror did (merged rows can carry older clocks than ours),
    // so other devices notice; an unchanged mirror keeps its clock and isn't pushed again.
    let clock = if save_mirror(c, &m, &snap)? > 0 { hlc.tick() } else { hlc.last() };
    kv_put(c, "hlc", &clock)?;
    Ok((m, clock, proj))
}

/// Another device's state file as a mirror: v2 carries one, v1 (older apps) is converted.
pub fn remote_mirror(v: &Value) -> Option<crdt::Mirror> {
    if let Some(m) = v.get("crdt").filter(|m| m.is_object()) { return serde_json::from_value(m.clone()).ok(); }
    let st: State = serde_json::from_value(v.clone()).ok()?;
    let lists: [(&str, &Vec<Value>); 9] = [("books", &st.books), ("collections", &st.collections), ("annotations", &st.annotations), ("bookmarks", &st.bookmarks),
        ("notes", &st.notes), ("progress", &st.progress), ("cards", &st.cards), ("plans", &st.plans), ("reviews", &st.reviews)];
    Some(crdt::from_v1(&st.device_id, &lists, &st.tombstones))
}

/// The state file this device publishes: the mirror, plus the v1 lists older apps read.
pub fn publish(me: &str, device_name: &str, m: &crdt::Mirror, clock: &str) -> State {
    let mut v1 = crdt::to_v1(m);
    let mut take = |k: &str| v1.remove(k).unwrap_or_default();
    State {
        device_id: me.into(), device_name: device_name.into(), exported_at: now(),
        books: take("books"), collections: take("collections"), annotations: take("annotations"), bookmarks: take("bookmarks"), notes: take("notes"),
        progress: take("progress"), cards: take("cards"), reviews: take("reviews"), tombstones: take("tombstones"), plans: take("plans"),
        format: Some(2), clock: Some(clock.into()), crdt: Some(m.clone()),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncConfig {
    pub enabled: bool,
    pub target: Option<Target>,
    #[serde(default)]
    pub sync_files: bool,
    #[serde(default = "default_name")]
    pub device_name: String,
    #[serde(default)]
    pub backup_daily: bool,
    #[serde(default = "default_keep")]
    pub backup_keep: usize,
    /// End-to-end encryption on (key lives in the Keychain).
    #[serde(default)]
    pub encrypted: bool,
}
fn default_name() -> String { "This Mac".into() }
fn default_keep() -> usize { 10 }
impl Default for SyncConfig {
    fn default() -> Self { Self { enabled: false, target: None, sync_files: false, device_name: default_name(), backup_daily: false, backup_keep: 10, encrypted: false } }
}

/// Pull everyone else's state, merge it with this device's edits, push the result, and exchange files.
/// A device also writes `sync/devices/<id>/clock` (a few bytes) so others skip downloading an unchanged state.
pub async fn run(db: &Db, target: &Store, cfg: &SyncConfig, download_dir: &Path, media_dir: Option<&Path>, covers_dir: Option<&Path>) -> AppResult<SyncReport> {
    let mut report = SyncReport { at: now(), ..Default::default() };
    let me = db.with(|c| device_id(c))?;
    let fresh = db.with(|c| Ok(!c.query_row("SELECT EXISTS(SELECT 1 FROM sync_mirror)", [], |r| r.get::<_, bool>(0))?))?;

    let mut remotes: Vec<Value> = vec![];
    let mut seen: Vec<(String, String)> = vec![];
    for dev in target.list("sync/devices").await? {
        if dev == me { continue; }
        let cursor: Option<String> = db.with(|c| Ok(c.query_row("SELECT seen_at FROM sync_cursors WHERE device_id = ?", [&dev], |r| r.get(0)).optional()?))?;
        let clock = target.get(&format!("sync/devices/{dev}/clock")).await?.map(|b| String::from_utf8_lossy(&b).trim().to_string());
        if !fresh && clock.is_some() && clock == cursor { continue; }
        let Some(bytes) = target.get(&format!("sync/devices/{dev}/state.json")).await? else { continue };
        let Ok(v) = serde_json::from_slice::<Value>(&bytes) else { continue };
        let mark = clock.or_else(|| s(&v, "exported_at")).unwrap_or_default();
        if !fresh && cursor.as_deref() == Some(mark.as_str()) { continue; }
        seen.push((dev, mark));
        remotes.push(v);
    }
    report.pulled_devices = remotes.len();
    let (mirror, clock, proj) = db.with(|c| sync_local(c, &me, &remotes, &mut report))?;
    report.book_ids = proj.book_ids.iter().copied().collect();
    report.tables = proj.tables.iter().cloned().collect();
    drop(remotes);

    if cfg.sync_files {
        let remote: HashSet<String> = target.list("sync/files").await?.into_iter().collect();
        // Upload local files that aren't there yet.
        let local: Vec<(String, String, String)> = db.with(|c| Ok(c.prepare("SELECT hash, format, path FROM files WHERE missing = 0 AND hash IS NOT NULL")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<_, _>>()?))?;
        for (h, fmt, path) in &local {
            let name = format!("{h}.{fmt}");
            if !remote.contains(&name) {
                if let Ok(bytes) = std::fs::read(path) {
                    target.put(&format!("sync/files/{name}"), bytes).await?;
                    report.files_up += 1;
                }
            }
        }
        // Download files for books we only know from other devices.
        let wanted: Vec<(i64, String, String, String)> = db.with(|c| {
            let mut out = vec![];
            for dev in remote_book_files(c)? { out.push(dev); }
            Ok(out)
        })?;
        let _ = &wanted;
        let mut by_hash: HashMap<String, (i64, String, String)> = HashMap::new();
        for (bid, h, fmt, title) in wanted { by_hash.entry(h).or_insert((bid, fmt, title)); }
        for (h, (bid, fmt, title)) in by_hash {
            let name = format!("{h}.{fmt}");
            if !remote.contains(&name) { continue; }
            let Some(bytes) = target.get(&format!("sync/files/{name}")).await? else { continue };
            std::fs::create_dir_all(download_dir)?;
            let safe = crate::downloads::sanitize_name(&title);
            let mut dest = download_dir.join(format!("{safe}.{fmt}"));
            if dest.exists() { dest = download_dir.join(format!("{safe} ({}).{fmt}", &h[..6])); }
            std::fs::write(&dest, &bytes)?;
            db.with(|c| Ok(c.execute("INSERT OR IGNORE INTO files (book_id, path, format, size, hash, mtime) VALUES (?, ?, ?, ?, ?, ?)", params![bid, dest.to_string_lossy(), fmt, bytes.len() as i64, h, chrono::Utc::now().timestamp()]).map(|_| ())?))?;
            report.files_down += 1;
        }
    }

    // Card images (image-occlusion) are small: always synced, content-addressed under sync/media/.
    if let Some(media_dir) = media_dir {
        let remote: HashSet<String> = target.list("sync/media").await?.into_iter().collect();
        for name in db.with(|c| crate::cards::media_names(c))? {
            let local = media_dir.join(&name);
            if local.exists() {
                if !remote.contains(&name) { if let Ok(b) = std::fs::read(&local) { target.put(&format!("sync/media/{name}"), b).await?; } }
            } else if remote.contains(&name) {
                if let Some(b) = target.get(&format!("sync/media/{name}")).await? {
                    // Content-addressed: only accept bytes that match their name.
                    if format!("{}.png", blake3::hash(&b).to_hex()) == name { std::fs::create_dir_all(media_dir)?; std::fs::write(&local, b)?; }
                }
            }
        }
    }

    if let Some(dir) = covers_dir { sync_covers(db, target, dir, &mirror, &mut report).await?; }

    // Push only when something changed since our last push (or the file is missing).
    let pushed = db.with(|c| kv_get(c, "sync_pushed"))?;
    if pushed.as_deref() != Some(clock.as_str()) || target.get(&format!("sync/devices/{me}/clock")).await?.is_none() {
        let st = publish(&me, &cfg.device_name, &mirror, &clock);
        target.put(&format!("sync/devices/{me}/state.json"), serde_json::to_vec(&st)?).await?;
        target.put(&format!("sync/devices/{me}/clock"), clock.clone().into_bytes()).await?;
        db.with(|c| kv_put(c, "sync_pushed", &clock))?;
    }
    db.with(|c| {
        for (dev, mark) in &seen { c.execute("INSERT INTO sync_cursors (device_id, seen_at) VALUES (?1, ?2) ON CONFLICT(device_id) DO UPDATE SET seen_at = ?2", params![dev, mark])?; }
        Ok(())
    })?;
    Ok(report)
}

/// Covers travel content-addressed as `sync/media/covers/<blake3>.jpg`: upload ours, fetch the ones the mirror wants.
async fn sync_covers(db: &Db, target: &Store, dir: &Path, m: &crdt::Mirror, report: &mut SyncReport) -> AppResult<()> {
    let wanted: Vec<(i64, String)> = db.with(|c| Ok(c.prepare("SELECT CAST(substr(key, 12) AS INTEGER), value FROM kv WHERE key LIKE 'cover_want:%'")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?))?;
    let ours: Vec<(i64, String, String)> = db.with(|c| {
        let mut out = vec![];
        let books: Vec<(i64, String, String)> = c.prepare("SELECT id, uid, cover_path FROM books WHERE cover_path IS NOT NULL")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<_, _>>()?;
        for (id, uid, path) in books {
            if wanted.iter().any(|(w, _)| *w == id) { continue; }
            // Only covers the synced library names (not ones another device replaced).
            let synced = m.get("books").and_then(|t| t.get(&uid)).and_then(|r| r.d.get("cover")).and_then(|v| v.as_str()).map(String::from);
            if let (Some(h), Some(sh)) = (cover_hash(c, id, &path)?, synced) { if h == sh { out.push((id, h, path)); } }
        }
        Ok(out)
    })?;
    if wanted.is_empty() && ours.is_empty() { return Ok(()); }
    let remote: HashSet<String> = target.list("sync/media/covers").await?.into_iter().collect();
    for (_, h, path) in &ours {
        let name = format!("{h}.jpg");
        if !remote.contains(&name) { if let Ok(b) = std::fs::read(path) { target.put(&format!("sync/media/covers/{name}"), b).await?; } }
    }
    for (id, h) in wanted {
        let name = format!("{h}.jpg");
        if !remote.contains(&name) { continue; }
        let Some(b) = target.get(&format!("sync/media/covers/{name}")).await? else { continue };
        if blake3::hash(&b).to_hex().to_string() != h { continue; }
        std::fs::create_dir_all(dir)?;
        let path = dir.join(format!("{id}.jpg"));
        std::fs::write(&path, &b)?;
        let p = path.to_string_lossy().to_string();
        db.with(|c| {
            c.execute("UPDATE books SET cover_path = ? WHERE id = ?", params![p, id])?;
            if let Some(st) = cover_stamp(&p) { kv_put(c, &format!("cover_hash:{id}"), &format!("{st}|{h}"))?; }
            c.execute("DELETE FROM kv WHERE key = ?", [format!("cover_want:{id}")])?;
            Ok(())
        })?;
        report.files_down += 1;
        if !report.book_ids.contains(&id) { report.book_ids.push(id); }
    }
    Ok(())
}

/// (book_id, hash, format, title) for synced books that have no local file but whose state lists one.
/// The hashes come from the remote state we stored in kv during merge (`remote_files:<uid>`).
fn remote_book_files(c: &Connection) -> AppResult<Vec<(i64, String, String, String)>> {
    let mut st = c.prepare(
        "SELECT b.id, json_extract(j.value, '$.hash'), json_extract(j.value, '$.format'), b.title
         FROM books b JOIN kv ON kv.key = 'remote_files:' || b.uid, json_each(kv.value) j
         WHERE NOT EXISTS (SELECT 1 FROM files f WHERE f.book_id = b.id)",
    )?;
    let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect::<Result<_, _>>()?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::store;
    use crate::reading::{self, Annotation, Note};

    fn ann(book: i64, id: &str, comment: &str) -> Annotation {
        Annotation { id: id.into(), book_id: book, kind: "highlight".into(), color: Some("#ffd400".into()), anchor: serde_json::json!({"page": 1, "rects": []}), page_label: None, text: Some("t".into()), comment: Some(comment.into()), tags: vec![], style: None, created_at: String::new(), updated_at: String::new() }
    }

    #[test]
    fn two_devices_converge() {
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        rt.block_on(async {
            let shared = tempfile::tempdir().unwrap();
            let dl = tempfile::tempdir().unwrap();
            let folder = Target::Folder { path: shared.path().to_string_lossy().to_string() };
            // Run the whole two-device scenario through an encrypted store.
            let (_, key) = crate::crypto::new_header("test passphrase").unwrap();
            let target = Store { target: folder.clone(), key: Some(key) };
            let cfg = SyncConfig { enabled: true, target: Some(folder), ..Default::default() };
            let a = Db::open_in_memory().unwrap();
            let b = Db::open_in_memory().unwrap();

            // Device A: a book (with a file hash), a collection, an annotation and a note.
            let (book_a, note_id) = a.with(|c| {
                let id = store::insert_book(c, "Shared Book", &["Ada".into()], Some(2020))?;
                c.execute("UPDATE books SET metadata_source = 'Open Library' WHERE id = ?", [id])?; // identified here; B's copy isn't
                c.execute("INSERT INTO files (book_id, path, format, size, hash) VALUES (?, '/a/x.pdf', 'pdf', 1, 'hash1')", [id])?;
                let col = store::create_collection(c, "Reading list", None)?;
                store::set_book_collection(c, &[id], col, true)?;
                reading::upsert_annotation(c, &ann(id, "ann-1", "from A"))?;
                let n = reading::upsert_note(c, &Note { id: String::new(), book_id: Some(id), title: "N".into(), body: "v1".into(), created_at: String::new(), updated_at: String::new() })?;
                c.execute("INSERT INTO study_plans (id, title, settings, days) VALUES ('plan-1', 'Finish it', ?1, ?2)", params![
                    serde_json::json!({"books": [{"book_id": id}]}).to_string(),
                    serde_json::json!([{"date": "2026-11-09", "book_id": id, "unit": "p", "from": 1, "to": 20}]).to_string()])?;
                Ok((id, n.id))
            }).unwrap();
            let (media_a, media_b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
            let png = [&[0x89, b'P', b'N', b'G'][..], b"diagram"].concat();
            let img = crate::cards::save_media(media_a.path(), &png).unwrap();
            a.with(|c| { c.execute("INSERT INTO cards (id, front, fsrs, due, kind, media) VALUES ('occ-1', 'Diagram', '{}', '2026-01-01', 'occlusion', ?)", [serde_json::json!({"image": img, "masks": [], "target": 0}).to_string()])?; Ok(()) }).unwrap();
            // Device B already has the same file locally (different path) → should adopt, not duplicate.
            b.with(|c| {
                let id = store::insert_book(c, "x", &[], None)?;
                c.execute("INSERT INTO files (book_id, path, format, size, hash) VALUES (?, '/b/x.pdf', 'pdf', 1, 'hash1')", [id])?;
                Ok(())
            }).unwrap();

            run(&a, &target, &cfg, dl.path(), Some(media_a.path()), None).await.unwrap();
            let dev_dir = std::fs::read_dir(shared.path().join("sync/devices")).unwrap().next().unwrap().unwrap().path();
            let raw = std::fs::read(dev_dir.join("state.json")).unwrap();
            assert!(crate::crypto::is_sealed(&raw) && !String::from_utf8_lossy(&raw).contains("Shared Book"), "state is encrypted at rest");
            let r = run(&b, &target, &cfg, dl.path(), Some(media_b.path()), None).await.unwrap();
            assert_eq!(r.pulled_devices, 1);
            assert_eq!(std::fs::read(media_b.path().join(&img)).unwrap(), png, "card image synced");
            b.with(|c| {
                let n: i64 = c.query_row("SELECT count(*) FROM books", [], |x| x.get(0))?;
                assert_eq!(n, 1, "matched by file hash, no duplicate");
                let t: String = c.query_row("SELECT title FROM books", [], |x| x.get(0))?;
                assert_eq!(t, "Shared Book");
                let in_col: i64 = c.query_row("SELECT count(*) FROM book_collections bc JOIN collections c ON c.id = bc.collection_id WHERE c.name = 'Reading list'", [], |x| x.get(0))?;
                assert_eq!(in_col, 1);
                assert_eq!(reading::list_annotations(c, None)?.len(), 1);
                let bid: i64 = c.query_row("SELECT id FROM books", [], |x| x.get(0))?;
                let days: String = c.query_row("SELECT days FROM study_plans WHERE id = 'plan-1'", [], |x| x.get(0))?;
                let days: Value = serde_json::from_str(&days).unwrap();
                assert_eq!(days[0]["book_id"], bid, "plan day points at B's local book id");
                let kind: String = c.query_row("SELECT kind FROM cards WHERE id = 'occ-1'", [], |x| x.get(0))?;
                assert_eq!(kind, "occlusion");
                Ok(())
            }).unwrap();

            // B edits the annotation and deletes nothing; A deletes the note; both sync.
            std::thread::sleep(std::time::Duration::from_millis(5));
            b.with(|c| {
                let bid: i64 = c.query_row("SELECT id FROM books", [], |x| x.get(0))?;
                reading::upsert_annotation(c, &ann(bid, "ann-1", "edited on B")).map(|_| ())
            }).unwrap();
            a.with(|c| reading::delete_note(c, &note_id)).unwrap();
            run(&b, &target, &cfg, dl.path(), None, None).await.unwrap();
            run(&a, &target, &cfg, dl.path(), None, None).await.unwrap();
            run(&b, &target, &cfg, dl.path(), None, None).await.unwrap();
            a.with(|c| { assert_eq!(reading::list_annotations(c, Some(book_a))?[0].comment.as_deref(), Some("edited on B")); Ok(()) }).unwrap();
            b.with(|c| { assert!(reading::list_notes(c, None, true)?.is_empty(), "deletion propagated"); Ok(()) }).unwrap();
        });
    }

    /// Writes the interop fixtures the phone web app's tests read (src/mobile/sync/__fixtures__/):
    /// a real desktop `state.json`, a `crypto.json` for a known passphrase, and that state sealed with it.
    /// Regenerate after changing the sync format:  cargo test export_mobile_fixtures -- --ignored
    #[test]
    #[ignore]
    fn export_mobile_fixtures() {
        let out = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/mobile/sync/__fixtures__");
        std::fs::create_dir_all(&out).unwrap();
        let db = Db::open_in_memory().unwrap();
        let st = db.with(|c| {
            let id = store::insert_book(c, "Shared Book", &["Ada Lovelace".into()], Some(2020))?;
            c.execute("INSERT INTO files (book_id, path, format, size, hash) VALUES (?, '/lib/shared.epub', 'epub', 1234, 'hash-epub-1')", [id])?;
            let col = store::create_collection(c, "Reading list", None)?;
            store::set_book_collection(c, &[id], col, true)?;
            reading::upsert_annotation(c, &Annotation { anchor: serde_json::json!({"cfi": "epubcfi(/6/4!/4/2,/1:0,/1:10)"}), ..ann(id, "ann-1", "from desktop") })?;
            reading::upsert_bookmark(c, &reading::Bookmark { id: "bm-1".into(), book_id: id, locator: serde_json::json!({"cfi": "epubcfi(/6/8)"}), label: Some("Chapter 2".into()), created_at: String::new() })?;
            reading::upsert_note(c, &Note { id: "note-1".into(), book_id: Some(id), title: "Thoughts".into(), body: "desktop body".into(), created_at: String::new(), updated_at: String::new() })?;
            reading::save_progress(c, &reading::Progress { book_id: id, locator: Some(serde_json::json!({"cfi": "epubcfi(/6/10)"})), percent: 0.42, settings: None, updated_at: Some("2026-12-01T10:00:00.000Z".into()) })?;
            c.execute("INSERT INTO cards (id, book_id, annotation_id, front, back, fsrs, due, is_new) VALUES ('card-1', ?, 'ann-1', 'Who wrote it?', 'Ada', '{}', '2026-01-01T00:00:00.000Z', 0)", [id])?;
            c.execute("INSERT INTO reviews (card_id, rating, reviewed_at, seconds) VALUES ('card-1', 3, '2026-11-30T09:00:00.000Z', 7)", [])?;
            // A deleted annotation leaves a tombstone.
            reading::upsert_annotation(c, &ann(id, "ann-gone", "deleted"))?;
            reading::delete_annotation(c, "ann-gone")?;
            // The same library as a v2 desktop publishes it (mirror + v1 lists).
            let mut r = SyncReport::default();
            let me = device_id(c)?;
            let (m, clock, _) = sync_local(c, &me, &[], &mut r)?;
            std::fs::write(out.join("desktop-state-v2.json"), serde_json::to_vec_pretty(&publish(&me, "Test Mac", &m, &clock)).unwrap()).unwrap();
            export(c, "Test Mac")
        }).unwrap();
        let json = serde_json::to_vec_pretty(&st).unwrap();
        std::fs::write(out.join("desktop-state.json"), &json).unwrap();
        let (h, key) = crate::crypto::new_header("correct horse battery staple").unwrap();
        std::fs::write(out.join("crypto.json"), serde_json::to_vec_pretty(&h).unwrap()).unwrap();
        std::fs::write(out.join("desktop-state.sealed"), crate::crypto::seal(&key, &json)).unwrap();
        std::fs::write(out.join("key.hex"), crate::crypto::key_to_hex(&key)).unwrap();
    }

    /// The phone writes its own state.json (v1 shape in this fixture: an un-updated phone); the desktop must merge it.
    #[test]
    fn merges_phone_state_fixture() {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/mobile/sync/__fixtures__/phone-state.json");
        let Ok(raw) = std::fs::read(&path) else { return };
        let phone: Value = serde_json::from_slice(&raw).expect("phone state parses");
        let desktop: Value = serde_json::from_slice(&std::fs::read(path.with_file_name("desktop-state.json")).unwrap()).unwrap();
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            let mut r = SyncReport::default();
            sync_local(c, "me", &[desktop.clone(), phone.clone()], &mut r)?;
            let a = reading::list_annotations(c, None)?;
            assert!(a.iter().any(|x| x.id == "ann-1" && x.comment.as_deref() == Some("edited on phone")), "phone edit wins (newer)");
            assert!(a.iter().any(|x| x.id == "ann-phone"), "annotation made on the phone arrives");
            let bid: i64 = c.query_row("SELECT id FROM books", [], |x| x.get(0))?;
            let p = reading::get_progress(c, bid)?;
            assert!((p.percent - 0.77).abs() < 1e-9, "phone progress wins");
            assert_eq!(p.locator, Some(serde_json::json!({"cfi": "epubcfi(/6/12)"})));
            let reviews: i64 = c.query_row("SELECT count(*) FROM reviews WHERE card_id = 'card-1'", [], |x| x.get(0))?;
            assert_eq!(reviews, 2, "phone review added to the desktop's");
            let bm: i64 = c.query_row("SELECT count(*) FROM bookmarks", [], |x| x.get(0))?;
            assert_eq!(bm, 0, "bookmark deleted on the phone");
            let authors: String = c.query_row("SELECT authors FROM books", [], |x| x.get(0))?;
            assert_eq!(authors, r#"["Ada Lovelace"]"#);
            // Merging again changes nothing.
            let mut r2 = SyncReport::default();
            sync_local(c, "me", &[desktop, phone], &mut r2)?;
            assert_eq!((r2.applied, r2.deleted), (0, 0));
            Ok(())
        }).unwrap();
    }

    /// Two desktops (each its own SQLite) syncing through mirrors, no network: device i publishes, j merges.
    fn exchange(from: &Db, from_id: &str, to: &Db, to_id: &str) -> SyncReport {
        let st = from.with(|c| { let mut r = SyncReport::default(); let (m, clock, _) = sync_local(c, from_id, &[], &mut r)?; Ok(publish(from_id, from_id, &m, &clock)) }).unwrap();
        let v = serde_json::to_value(&st).unwrap();
        to.with(|c| { let mut r = SyncReport::default(); sync_local(c, to_id, &[v], &mut r)?; Ok(r) }).unwrap()
    }

    fn book_with_file(c: &Connection, title: &str, hash: &str) -> AppResult<i64> {
        let id = store::insert_book(c, title, &[], None)?;
        c.execute("INSERT INTO files (book_id, path, format, size, hash) VALUES (?, ?, 'pdf', 1, ?)", params![id, format!("/x/{hash}.pdf"), hash])?;
        Ok(id)
    }

    #[test]
    fn concurrent_note_edits_keep_both() {
        let (a, b) = (Db::open_in_memory().unwrap(), Db::open_in_memory().unwrap());
        a.with(|c| reading::upsert_note(c, &Note { id: "n1".into(), book_id: None, title: "Ideas".into(), body: "v1".into(), created_at: String::new(), updated_at: String::new() }).map(|_| ())).unwrap();
        exchange(&a, "A", &b, "B");
        exchange(&b, "B", &a, "A");
        let edit = |db: &Db, body: &str| db.with(|c| reading::upsert_note(c, &Note { id: "n1".into(), book_id: None, title: "Ideas".into(), body: body.into(), created_at: String::new(), updated_at: String::new() }).map(|_| ())).unwrap();
        edit(&a, "edited on A");
        std::thread::sleep(std::time::Duration::from_millis(3));
        edit(&b, "edited on B");
        let r = exchange(&a, "A", &b, "B");
        exchange(&b, "B", &a, "A");
        assert_eq!(r.conflicts, 1);
        for db in [&a, &b] {
            db.with(|c| {
                let notes = reading::list_notes(c, None, true)?;
                assert_eq!(notes.len(), 2);
                assert!(notes.iter().any(|n| n.id == "n1" && n.body == "edited on B"));
                assert!(notes.iter().any(|n| n.title == "Ideas (conflict copy)" && n.body == "edited on A"));
                Ok(())
            }).unwrap();
        }
    }

    /// The bug that showed "Unknown author" on the phone: the phone bumped the whole book row when the book was
    /// opened, so its empty authors beat the desktop's. Per-field clocks keep both edits.
    #[test]
    fn status_on_one_device_and_metadata_on_another_both_survive() {
        let (a, b) = (Db::open_in_memory().unwrap(), Db::open_in_memory().unwrap());
        a.with(|c| book_with_file(c, "Paper", "h1").map(|_| ())).unwrap();
        exchange(&a, "A", &b, "B");
        exchange(&b, "B", &a, "A");
        a.with(|c| Ok(c.execute("UPDATE books SET authors = '[\"Martin Kleppmann\"]', year = 2017", []).map(|_| ())?)).unwrap();
        b.with(|c| Ok(c.execute("UPDATE books SET status = 'reading'", []).map(|_| ())?)).unwrap();
        exchange(&b, "B", &a, "A");
        exchange(&a, "A", &b, "B");
        for db in [&a, &b] {
            db.with(|c| {
                let (au, y, st): (String, i64, String) = c.query_row("SELECT authors, year, status FROM books", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
                assert_eq!((au.as_str(), y, st.as_str()), (r#"["Martin Kleppmann"]"#, 2017, "reading"));
                Ok(())
            }).unwrap();
        }
    }

    /// After a sync writes the merged library into SQLite, reading it back must match the mirror exactly:
    /// otherwise the next sync would stamp the difference and the devices would echo edits forever.
    #[test]
    fn projection_reads_back_identically_no_echo() {
        let (a, b) = (Db::open_in_memory().unwrap(), Db::open_in_memory().unwrap());
        a.with(|c| {
            let id = store::insert_book(c, "Rich Book", &["Ada".into(), "Grace".into()], Some(2020))?;
            c.execute("INSERT INTO files (book_id, path, format, size, hash) VALUES (?, '/a/x.pdf', 'pdf', 10, 'hx')", [id])?;
            c.execute("UPDATE books SET subtitle='S', series='Ser', series_index=2.5, rating=4, favorite=1, status='finished', description='D', num_pages=300 WHERE id = ?", [id])?;
            let col = store::create_collection(c, "Shelf", None)?;
            let sub = store::create_collection(c, "Sub", Some(col))?;
            store::set_book_collection(c, &[id], sub, true)?;
            c.execute("INSERT INTO tags (name, color) VALUES ('db', '#f00')", [])?;
            c.execute("INSERT INTO book_tags (book_id, tag_id) SELECT ?, id FROM tags WHERE name = 'db'", [id])?;
            reading::upsert_annotation(c, &Annotation { style: Some("underline".into()), page_label: Some("iv".into()), tags: vec!["t".into()], ..ann(id, "a1", "c") })?;
            reading::upsert_bookmark(c, &reading::Bookmark { id: "bm".into(), book_id: id, locator: serde_json::json!({"page": 3}), label: None, created_at: String::new() })?;
            reading::save_progress(c, &reading::Progress { book_id: id, locator: Some(serde_json::json!({"page": 9})), percent: 0.3, settings: Some(serde_json::json!({"zoom": 1.25})), updated_at: None })?;
            c.execute("INSERT INTO cards (id, book_id, annotation_id, front, back, fsrs, due, is_new) VALUES ('k1', ?, 'a1', 'F', 'B', '{\"s\":1}', '2026-01-01T00:00:00.000Z', 0)", [id])?;
            c.execute("INSERT INTO reviews (card_id, rating, reviewed_at, seconds) VALUES ('k1', 4, '2026-11-30T09:00:00.000Z', 7)", [])?;
            c.execute("INSERT INTO study_plans (id, title, settings, days) VALUES ('p1', 'Plan', ?1, ?2)", params![
                serde_json::json!({"books": [{"book_id": id}, {"book_id": 999}]}).to_string(), serde_json::json!([{"date": "2026-11-09", "book_id": id}]).to_string()])?;
            c.execute("INSERT INTO kv (key, value) VALUES ('assistant_chat:' || ?1, ?2)", params![id, serde_json::json!({"v": 1, "scope": "book", "mode": "research",
                "history": {"provider": "anthropic", "messages": [{"role": "user", "content": "secret history"}]},
                "turns": [{"user": "q", "answer": format!("See [{id}:p.77]."), "sources": [{"n": 1, "book_id": id, "title": "Rich Book", "loc": "p.77", "text": "t"}], "tools": [], "proposals": [], "mode": "research"}]}).to_string()])?;
            Ok(())
        }).unwrap();
        exchange(&a, "A", &b, "B");
        // B now holds everything; a further sync on B must find nothing to stamp.
        b.with(|c| {
            let (mut m, _) = load_mirror(c)?;
            let live = live(c)?;
            let mut n = 0;
            let changed = crdt::stamp(&mut m, &live, &mut || { n += 1; crdt::clock_at(4_000_000_000_000 + n, 0, "B") }, "B", &crdt::StampOptions::default());
            if changed > 0 {
                let (orig, _) = load_mirror(c)?;
                for (t, tb) in &m { for (k, r) in tb { if orig.get(t).and_then(|x| x.get(k)) != Some(r) { eprintln!("echo: {t}|{k}: {:?}\n  was {:?}", r, orig.get(t).and_then(|x| x.get(k))); } } }
            }
            assert_eq!(changed, 0, "projected rows read back identically");
            let bid: i64 = c.query_row("SELECT id FROM books", [], |r| r.get(0))?;
            let chat: Value = serde_json::from_str(&kv_get(c, &format!("assistant_chat:{bid}"))?.unwrap()).unwrap();
            assert_eq!(chat["turns"][0]["answer"], format!("See [{bid}:p.77]."), "citations point at B's local book id");
            assert_eq!(chat["turns"][0]["sources"][0]["book_id"], bid);
            assert!(!chat.to_string().contains("secret history"), "provider history stays on its device");
            let days: String = c.query_row("SELECT days FROM study_plans", [], |r| r.get(0))?;
            assert_eq!(serde_json::from_str::<Value>(&days).unwrap()[0]["book_id"], bid);
            let parent: Option<String> = c.query_row("SELECT p.name FROM collections c JOIN collections p ON p.id = c.parent_id WHERE c.name = 'Sub'", [], |r| r.get(0)).optional()?;
            assert_eq!(parent.as_deref(), Some("Shelf"));
            Ok(())
        }).unwrap();
        // And syncing back to A changes nothing there.
        let r = exchange(&b, "B", &a, "A");
        assert_eq!((r.applied, r.deleted, r.conflicts), (0, 0, 0));
    }

    #[test]
    fn deletes_propagate_and_a_later_edit_wins_over_an_unseen_delete() {
        let (a, b) = (Db::open_in_memory().unwrap(), Db::open_in_memory().unwrap());
        let ida = a.with(|c| { let id = book_with_file(c, "B", "h1")?; reading::upsert_annotation(c, &ann(id, "x", "one"))?; reading::upsert_annotation(c, &ann(id, "y", "two"))?; Ok(id) }).unwrap();
        exchange(&a, "A", &b, "B");
        exchange(&b, "B", &a, "A");
        a.with(|c| reading::delete_annotation(c, "x")).unwrap();
        a.with(|c| { let mut r = SyncReport::default(); sync_local(c, "A", &[], &mut r).map(|_| ()) }).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(3));
        // B edits y and x after A's delete, without having seen it.
        b.with(|c| { let bid: i64 = c.query_row("SELECT id FROM books", [], |r| r.get(0))?; reading::upsert_annotation(c, &ann(bid, "x", "kept"))?; Ok(()) }).unwrap();
        exchange(&a, "A", &b, "B");
        exchange(&b, "B", &a, "A");
        for db in [&a, &b] { db.with(|c| { let l = reading::list_annotations(c, None)?; assert_eq!(l.len(), 2); assert!(l.iter().any(|x| x.id == "x" && x.comment.as_deref() == Some("kept"))); Ok(()) }).unwrap(); }
        // A plain delete propagates.
        a.with(|c| reading::delete_annotation(c, "y")).unwrap();
        exchange(&a, "A", &b, "B");
        b.with(|c| { assert!(reading::list_annotations(c, None)?.iter().all(|x| x.id != "y")); Ok(()) }).unwrap();
        let _ = ida;
    }

    #[test]
    fn same_file_on_both_devices_becomes_one_book_everywhere() {
        let (a, b) = (Db::open_in_memory().unwrap(), Db::open_in_memory().unwrap());
        a.with(|c| { let id = book_with_file(c, "From A", "same")?; reading::upsert_annotation(c, &ann(id, "xa", "a")).map(|_| ()) }).unwrap();
        b.with(|c| { let id = book_with_file(c, "From B", "same")?; reading::upsert_annotation(c, &ann(id, "xb", "b")).map(|_| ()) }).unwrap();
        exchange(&a, "A", &b, "B");
        exchange(&b, "B", &a, "A");
        exchange(&a, "A", &b, "B");
        let uids: Vec<String> = [&a, &b].iter().map(|db| db.with(|c| {
            let n: i64 = c.query_row("SELECT count(*) FROM books", [], |r| r.get(0))?;
            assert_eq!(n, 1);
            assert_eq!(reading::list_annotations(c, None)?.len(), 2, "both devices' annotations on the one book");
            Ok(c.query_row("SELECT uid FROM books", [], |r| r.get::<_, String>(0))?)
        }).unwrap()).collect();
        assert_eq!(uids[0], uids[1]);
    }

    #[test]
    fn covers_travel_by_content_hash() {
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        rt.block_on(async {
            let shared = tempfile::tempdir().unwrap();
            let (dl, ca, cb) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
            let folder = Target::Folder { path: shared.path().to_string_lossy().to_string() };
            let target = Store { target: folder.clone(), key: None };
            let cfg = SyncConfig { enabled: true, target: Some(folder), ..Default::default() };
            let (a, b) = (Db::open_in_memory().unwrap(), Db::open_in_memory().unwrap());
            let jpg = b"\xff\xd8\xff cover bytes".to_vec();
            a.with(|c| {
                let id = book_with_file(c, "Covered", "hc")?;
                let p = ca.path().join(format!("{id}.jpg"));
                std::fs::write(&p, &jpg)?;
                store::set_cover(c, id, &p.to_string_lossy())
            }).unwrap();
            run(&a, &target, &cfg, dl.path(), None, Some(ca.path())).await.unwrap();
            let h = blake3::hash(&jpg).to_hex().to_string();
            assert!(shared.path().join(format!("sync/media/covers/{h}.jpg")).exists(), "cover uploaded by hash");
            let r = run(&b, &target, &cfg, dl.path(), None, Some(cb.path())).await.unwrap();
            assert!(r.files_down >= 1);
            b.with(|c| {
                let p: String = c.query_row("SELECT cover_path FROM books", [], |r| r.get(0))?;
                assert_eq!(std::fs::read(p)?, jpg);
                Ok(())
            }).unwrap();
            // Nothing left to do: a second sync on each side pushes nothing new.
            let before = std::fs::read(shared.path().join(format!("sync/devices/{}/clock", b.with(|c| device_id(c)).unwrap()))).unwrap();
            run(&b, &target, &cfg, dl.path(), None, Some(cb.path())).await.unwrap();
            run(&a, &target, &cfg, dl.path(), None, Some(ca.path())).await.unwrap();
            run(&b, &target, &cfg, dl.path(), None, Some(cb.path())).await.unwrap();
            let after = std::fs::read(shared.path().join(format!("sync/devices/{}/clock", b.with(|c| device_id(c)).unwrap()))).unwrap();
            assert_eq!(before, after, "quiet once in sync (no echo, no re-push)");
        });
    }

    #[test]
    fn reads_an_older_apps_v1_state() {
        let (old, new) = (Db::open_in_memory().unwrap(), Db::open_in_memory().unwrap());
        let st = old.with(|c| { let id = book_with_file(c, "Old", "h9")?; reading::upsert_annotation(c, &ann(id, "o1", "from v1"))?; export(c, "Old Mac") }).unwrap();
        new.with(|c| {
            let mut r = SyncReport::default();
            sync_local(c, "N", &[serde_json::to_value(&st).unwrap()], &mut r)?;
            assert_eq!(reading::list_annotations(c, None)?[0].comment.as_deref(), Some("from v1"));
            // What we publish still has the v1 lists an older app merges.
            let (m, clock, _) = sync_local(c, "N", &[], &mut r)?;
            let out = publish("N", "New Mac", &m, &clock);
            assert_eq!(out.annotations.len(), 1);
            assert_eq!(out.books[0]["title"], "Old");
            assert!(out.crdt.is_some());
            Ok(())
        }).unwrap();
    }

    /// The desktop half of the phone end-to-end check (scratch harness): real `run` steps on a folder that a mock
    /// Dropbox also serves to the phone build. E2E_DIR = the folder, E2E_DB = this "desktop's" SQLite file,
    /// E2E_STEP = seed | annotate | dump. Not part of the normal suite.
    #[test]
    #[ignore]
    fn e2e_desktop_step() {
        let (Ok(dir), Ok(dbp), Ok(step)) = (std::env::var("E2E_DIR"), std::env::var("E2E_DB"), std::env::var("E2E_STEP")) else { return };
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        rt.block_on(async {
            let folder = Target::Folder { path: dir.clone() };
            let target = Store { target: folder.clone(), key: None };
            let cfg = SyncConfig { enabled: true, target: Some(folder), device_name: "Test Mac".into(), ..Default::default() };
            let db = Db::open(std::path::Path::new(&dbp)).unwrap();
            let dl = tempfile::tempdir().unwrap();
            match step.as_str() {
                "seed" => db.with(|c| {
                    let id = store::insert_book(c, "Pride and Prejudice", &["Jane Austen".into()], Some(1813))?;
                    c.execute("UPDATE books SET metadata_source = 'Open Library', publisher = 'T. Egerton' WHERE id = ?", [id])?;
                    c.execute("INSERT INTO files (book_id, path, format, size, hash) VALUES (?, '/lib/pride.epub', 'epub', 1, 'h-pride')", [id])?;
                    reading::upsert_annotation(c, &Annotation { anchor: serde_json::json!({"cfi": "epubcfi(/6/2!/4/4,/1:3,/1:40)"}), text: Some("It is a truth universally acknowledged".into()), ..ann(id, "desk-1", "from desktop") })?;
                    Ok(())
                }).unwrap(),
                "annotate" => db.with(|c| {
                    let id: i64 = c.query_row("SELECT book_id FROM files WHERE hash = 'h-pride'", [], |r| r.get(0))?;
                    reading::upsert_annotation(c, &Annotation { anchor: serde_json::json!({"cfi": "epubcfi(/6/2!/4/6,/1:3,/1:30)"}), text: Some("However little known".into()), ..ann(id, "desk-2", "live from desktop") }).map(|_| ())
                }).unwrap(),
                _ => {}
            }
            let r = run(&db, &target, &cfg, dl.path(), None, None).await.unwrap();
            let out = db.with(|c| Ok(serde_json::json!({
                "report": r,
                "books": rows(c, "SELECT uid, title, authors, publisher, status, (SELECT count(*) FROM files f WHERE f.book_id = books.id) AS files FROM books")?,
                "annotations": rows(c, "SELECT id, comment FROM annotations ORDER BY id")?,
                "bookmarks": rows(c, "SELECT id, label FROM bookmarks")?,
            }))).unwrap();
            println!("E2E:{out}");
        });
    }
}
