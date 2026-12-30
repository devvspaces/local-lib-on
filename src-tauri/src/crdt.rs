//! Sync format v2: a state-based CRDT. TypeScript twin: src/mobile/sync/crdt.ts — keep the two identical; the
//! fixtures in src/mobile/sync/__fixtures__/crdt-cases.json (written by the TS tests) are merged here too.
//!
//! Every device keeps a *mirror* of the synced library: per table, per row key, every field's value and the
//! hybrid-logical-clock time it was last written. Merging two mirrors takes, field by field, the value with the
//! larger clock, so devices that have seen the same writes hold the same library whatever order they synced in.
//! See the TS file's header for the rules (stamping by diff, `_del` field, per-element tags/collections/files,
//! note conflict copies, one canonical uid per file).
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap};

pub const TABLES: [&str; 10] = ["books", "collections", "annotations", "bookmarks", "notes", "progress", "cards", "plans", "reviews", "chats"];
pub const ZERO: &str = "0000000000000-0000-";
const HISTORY: usize = 20;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct MRow {
    pub d: Map<String, Value>,
    pub c: BTreeMap<String, String>,
    /// Note body: clocks of the versions it replaced.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub h: Option<Vec<String>>,
}

pub type Table = BTreeMap<String, MRow>;
pub type Mirror = BTreeMap<String, Table>;
pub type Live = BTreeMap<String, BTreeMap<String, Map<String, Value>>>;

pub fn empty_mirror() -> Mirror { TABLES.iter().map(|t| (t.to_string(), Table::new())).collect() }

// ── Hybrid logical clock ─────────────────────────────────────────────
pub fn clock_at(ms: i64, n: i64, dev: &str) -> String { format!("{:013}-{:04}-{}", ms.max(0), n.max(0), dev) }
pub fn clock_ms(c: &str) -> i64 { c.get(0..13).and_then(|s| s.parse().ok()).unwrap_or(0) }
pub fn clock_iso(c: &str) -> String {
    chrono::DateTime::from_timestamp_millis(clock_ms(c)).unwrap_or_default().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}
pub fn from_iso(iso: Option<&str>, dev: &str) -> String {
    match iso.and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok().or_else(|| chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S%.fZ").ok().map(|n| n.and_utc().fixed_offset()))) {
        Some(t) => clock_at(t.timestamp_millis(), 0, dev),
        None => ZERO.to_string(),
    }
}

#[derive(Debug, Clone)]
pub struct Hlc { pub dev: String, pub ms: i64, pub n: i64 }
impl Hlc {
    pub fn new(dev: &str, last: Option<&str>) -> Self { let mut h = Hlc { dev: dev.into(), ms: 0, n: 0 }; if let Some(l) = last { h.observe(l); } h }
    pub fn tick_at(&mut self, now: i64) -> String {
        if now > self.ms { self.ms = now; self.n = 0; } else { self.n += 1; if self.n > 9999 { self.ms += 1; self.n = 0; } }
        clock_at(self.ms, self.n, &self.dev)
    }
    pub fn tick(&mut self) -> String { self.tick_at(chrono::Utc::now().timestamp_millis()) }
    pub fn observe(&mut self, c: &str) {
        let ms = clock_ms(c);
        let n: i64 = c.get(14..18).and_then(|s| s.parse().ok()).unwrap_or(0);
        if ms > self.ms || (ms == self.ms && n > self.n) { self.ms = ms; self.n = n; }
    }
    pub fn last(&self) -> String { clock_at(self.ms, self.n, &self.dev) }
}

// ── Values ───────────────────────────────────────────────────────────
fn num_text(f: f64) -> String {
    if !f.is_finite() { return "null".into(); }
    if f == f.trunc() && f.abs() < 1e21 { format!("{}", f as i128) } else { format!("{}", f) }
}
/// Canonical text of a value: sorted keys, integral numbers without ".0" (same as the TS `canon`).
pub fn canon(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.as_i64().map(|i| i.to_string()).unwrap_or_else(|| num_text(n.as_f64().unwrap_or(f64::NAN))),
        Value::String(s) => serde_json::to_string(s).unwrap_or_default(),
        Value::Array(a) => format!("[{}]", a.iter().map(canon).collect::<Vec<_>>().join(",")),
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort();
            format!("{{{}}}", keys.iter().map(|k| format!("{}:{}", serde_json::to_string(k).unwrap_or_default(), canon(&o[*k]))).collect::<Vec<_>>().join(","))
        }
    }
}
fn canon_map(m: &Map<String, Value>) -> String { canon(&Value::Object(m.clone())) }
fn same(a: &Value, b: &Value) -> bool { canon(a) == canon(b) }
fn is_empty(v: &Value) -> bool { matches!(v, Value::Null) || v.as_str().map_or(false, |s| s.is_empty() || s == "[]") }
fn get<'a>(m: &'a Map<String, Value>, k: &str) -> &'a Value { m.get(k).unwrap_or(&Value::Null) }
fn parse_str(v: &Value) -> Value { v.as_str().and_then(|s| serde_json::from_str(s).ok()).unwrap_or(Value::Null) }
fn num(v: &Value) -> Option<Value> { v.as_f64().filter(|f| f.is_finite()).map(|_| v.clone()) }

// ── Table shapes: v1 row ⇄ fields ───────────────────────────────────
const BOOK_FIELDS: [&str; 22] = ["title", "subtitle", "authors", "year", "language", "publisher", "isbn", "doi", "series", "series_index", "description", "edition",
    "place", "num_pages", "item_type", "short_title", "metadata_source", "rating", "status", "favorite", "added_at", "cover"];
const BOOK_METADATA: [&str; 16] = ["title", "subtitle", "authors", "year", "language", "publisher", "isbn", "doi", "series", "series_index", "description", "edition",
    "place", "num_pages", "short_title", "cover"];

fn plain(t: &str) -> &'static [&'static str] {
    match t {
        "books" => &BOOK_FIELDS,
        "collections" => &["name", "sort", "parent_uid"],
        "annotations" => &["book_uid", "kind", "color", "anchor", "page_label", "text", "comment", "tags", "style", "created_at"],
        "bookmarks" => &["book_uid", "locator", "label", "created_at"],
        "notes" => &["book_uid", "title", "body", "created_at"],
        "progress" => &["settings"],
        "cards" => &["book_uid", "annotation_id", "front", "back", "kind", "media", "suspended", "created_at"],
        "plans" => &["title", "settings", "days", "active", "created_at"],
        "reviews" => &["card_id", "rating", "reviewed_at", "seconds"],
        "chats" => &["turns", "mode", "scope"],
        _ => &[],
    }
}
fn key_field(t: &str) -> &'static str {
    match t { "books" | "collections" => "uid", "progress" | "chats" => "book_uid", "reviews" => "", _ => "id" }
}
pub fn key_of(t: &str, r: &Map<String, Value>) -> Option<String> {
    if t == "reviews" {
        return match (get(r, "card_id").as_str(), get(r, "reviewed_at").as_str()) { (Some(c), Some(a)) => Some(format!("{c}|{a}")), _ => None };
    }
    get(r, key_field(t)).as_str().map(String::from)
}

pub fn flatten(t: &str, r: &Map<String, Value>) -> Map<String, Value> {
    let mut f = Map::new();
    for k in plain(t) { let v = get(r, k); if !v.is_null() { f.insert(k.to_string(), v.clone()); } }
    match t {
        "books" => {
            if let Value::Array(files) = parse_str(get(r, "files")) {
                for x in files {
                    if let Some(h) = x["hash"].as_str() {
                        let mut o = Map::new();
                        o.insert("format".into(), x.get("format").cloned().unwrap_or(Value::Null));
                        o.insert("name".into(), x.get("name").cloned().unwrap_or(Value::Null));
                        o.insert("size".into(), x.get("size").cloned().unwrap_or(Value::Null));
                        f.insert(format!("file:{h}"), Value::Object(o));
                    }
                }
            }
            if let Value::Array(tags) = parse_str(get(r, "tags")) {
                for x in tags {
                    if let Some(n) = x["name"].as_str() { f.insert(format!("tag:{n}"), x.get("color").filter(|c| !c.is_null()).cloned().unwrap_or(Value::from(""))); }
                }
            }
            if let Value::Array(cols) = parse_str(get(r, "collections")) {
                for u in cols { if let Some(u) = u.as_str() { f.insert(format!("col:{u}"), Value::from(1)); } }
            }
        }
        "progress" => {
            let mut p = Map::new();
            p.insert("locator".into(), get(r, "locator").clone());
            p.insert("percent".into(), num(get(r, "percent")).unwrap_or(Value::from(0)));
            f.insert("pos".into(), Value::Object(p));
        }
        "cards" => {
            let mut s = Map::new();
            s.insert("fsrs".into(), if get(r, "fsrs").is_null() { Value::from("{}") } else { get(r, "fsrs").clone() });
            s.insert("due".into(), get(r, "due").clone());
            s.insert("is_new".into(), num(get(r, "is_new")).unwrap_or(Value::from(1)));
            f.insert("sched".into(), Value::Object(s));
        }
        _ => {}
    }
    f
}

fn or(r: &mut Map<String, Value>, k: &str, v: Value) { if get(r, k).is_null() { r.insert(k.into(), v); } }

pub fn assemble(t: &str, key: &str, f: &Map<String, Value>) -> Map<String, Value> {
    let mut r = Map::new();
    if t == "reviews" {
        let i = key.rfind('|').unwrap_or(key.len());
        r.insert("card_id".into(), Value::from(&key[..i]));
        r.insert("reviewed_at".into(), Value::from(key.get(i + 1..).unwrap_or("")));
    } else {
        r.insert(key_field(t).into(), Value::from(key));
    }
    for k in plain(t) { r.insert(k.to_string(), get(f, k).clone()); }
    match t {
        "books" => {
            let (mut files, mut tags, mut cols) = (vec![], vec![], vec![]);
            let mut keys: Vec<&String> = f.keys().collect();
            keys.sort();
            for k in keys {
                let v = &f[k];
                if v.is_null() { continue; }
                if let Some(h) = k.strip_prefix("file:") {
                    let mut o = Map::new();
                    o.insert("hash".into(), Value::from(h));
                    for x in ["format", "name", "size"] { if !v[x].is_null() { o.insert(x.into(), v[x].clone()); } }
                    files.push(Value::Object(o));
                } else if let Some(n) = k.strip_prefix("tag:") {
                    let color = if v.as_str() == Some("") { Value::Null } else { v.clone() };
                    tags.push(serde_json::json!({ "name": n, "color": color }));
                } else if let Some(u) = k.strip_prefix("col:") {
                    cols.push(Value::from(u));
                }
            }
            r.insert("files".into(), Value::from(Value::Array(files).to_string()));
            r.insert("tags".into(), Value::from(Value::Array(tags).to_string()));
            r.insert("collections".into(), Value::from(Value::Array(cols).to_string()));
            or(&mut r, "authors", Value::from("[]"));
            or(&mut r, "item_type", Value::from("book"));
            or(&mut r, "status", Value::from("unread"));
            or(&mut r, "favorite", Value::from(0));
        }
        "progress" => {
            let p = get(f, "pos");
            r.insert("locator".into(), p.get("locator").cloned().unwrap_or(Value::Null));
            r.insert("percent".into(), p.get("percent").and_then(num).unwrap_or(Value::from(0)));
        }
        "cards" => {
            let s = get(f, "sched");
            r.insert("fsrs".into(), s.get("fsrs").filter(|v| !v.is_null()).cloned().unwrap_or(Value::from("{}")));
            r.insert("due".into(), s.get("due").cloned().unwrap_or(Value::Null));
            r.insert("is_new".into(), s.get("is_new").and_then(num).unwrap_or(Value::from(1)));
            or(&mut r, "back", Value::from(""));
            or(&mut r, "kind", Value::from("basic"));
            or(&mut r, "suspended", Value::from(0));
        }
        "annotations" => or(&mut r, "tags", Value::from("[]")),
        "plans" => or(&mut r, "active", Value::from(1)),
        "notes" => { or(&mut r, "title", Value::from("")); or(&mut r, "body", Value::from("")); }
        _ => {}
    }
    r
}

// ── Rows ─────────────────────────────────────────────────────────────
pub fn visible(r: &MRow) -> bool {
    if r.d.get("_del").and_then(|v| v.as_i64()) != Some(1) { return true; }
    let del = r.c.get("_del").map(String::as_str).unwrap_or(ZERO);
    r.c.iter().any(|(k, c)| k != "_del" && c.as_str() > del)
}
pub fn max_clock(r: &MRow) -> String { r.c.values().max().cloned().filter(|c| c.as_str() > ZERO).unwrap_or_else(|| ZERO.to_string()) }

// ── Stamping: live library → mirror ─────────────────────────────────
#[derive(Default)]
pub struct StampOptions<'a> {
    pub migrating: bool,
    /// Keys whose absence from the live library is not a delete (rows the device couldn't store).
    pub keep: Option<&'a dyn Fn(&str, &str) -> bool>,
}

/// Give every changed field a clock. Returns the number of rows that changed. `tick` makes this sync's clock.
pub fn stamp(m: &mut Mirror, live: &Live, tick: &mut dyn FnMut() -> String, dev: &str, opts: &StampOptions) -> usize {
    let mut changed = 0;
    let mut now: Option<String> = None;
    let mut clock = |now: &mut Option<String>| now.get_or_insert_with(|| tick()).clone();
    for t in TABLES {
        let Some(rows) = live.get(t) else { continue };
        let mt = m.entry(t.to_string()).or_default();
        for (key, row) in rows {
            let f = flatten(t, row);
            let fresh = !mt.contains_key(key);
            let r = mt.entry(key.clone()).or_default();
            let mut row_changed = false;
            let mut fields: BTreeSet<String> = f.keys().cloned().collect();
            fields.extend(r.d.keys().cloned());
            fields.remove("_del");
            for k in fields {
                let nv = f.get(&k).cloned().unwrap_or(Value::Null);
                if nv.is_null() && (k.starts_with("file:") || (t == "books" && k == "cover")) { continue; }
                let ov = r.d.get(&k).cloned().unwrap_or(Value::Null);
                if same(&nv, &ov) && (r.c.contains_key(&k) || nv.is_null()) { continue; }
                if t == "notes" && k == "body" {
                    if let Some(old) = r.c.get("body").cloned() {
                        let mut h = r.h.take().unwrap_or_default();
                        h.push(old);
                        let skip = h.len().saturating_sub(HISTORY);
                        r.h = Some(h.split_off(skip));
                    }
                }
                // A book this device never identified (no metadata_source) yields its metadata to any identified or
                // hand-edited copy elsewhere; so does an empty value. Same rule as the TS twin.
                let weak = t == "books" && is_empty(get(row, "metadata_source"));
                let when = if fresh && t == "books" && BOOK_METADATA.contains(&k.as_str()) && (weak || is_empty(&nv)) { ZERO.to_string() }
                    else if !opts.migrating || !fresh { clock(&mut now) }
                    else { from_iso(row.get("updated_at").or(row.get("reviewed_at")).or(row.get("created_at")).and_then(|v| v.as_str()), dev) };
                if nv.is_null() { r.d.remove(&k); } else { r.d.insert(k.clone(), nv); }
                r.c.insert(k, when);
                row_changed = true;
            }
            if !visible(r) { r.d.insert("_del".into(), Value::from(0)); r.c.insert("_del".into(), clock(&mut now)); row_changed = true; }
            if row_changed { changed += 1; } else if fresh { mt.remove(key); }
        }
        let gone: Vec<String> = mt.iter().filter(|(k, r)| !rows.contains_key(*k) && visible(r) && !opts.keep.map_or(false, |f| f(t, k))).map(|(k, _)| k.clone()).collect();
        for k in gone {
            let r = mt.get_mut(&k).unwrap();
            r.d.insert("_del".into(), Value::from(1));
            r.c.insert("_del".into(), clock(&mut now));
            changed += 1;
        }
    }
    changed
}

// ── Merge: mirror ∪ mirror ───────────────────────────────────────────
#[derive(Debug, Default)]
pub struct MergeResult {
    /// "table|key" of rows whose visible content changed locally.
    pub changed: BTreeSet<String>,
    pub conflicts: usize,
    /// Local book uids renamed to the canonical uid of the same file.
    pub renamed: BTreeMap<String, String>,
}

fn conflict_id(id: &str, clock: &str) -> String { format!("{id}~{}", clock.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>()) }

fn merge_field(dst: &mut MRow, src: &MRow, k: &str) -> bool {
    let Some(sc) = src.c.get(k) else { return false };
    let sv = src.d.get(k).cloned().unwrap_or(Value::Null);
    let take = match dst.c.get(k) {
        None => true,
        // Equal clocks (e.g. two never-identified copies at ZERO): a value beats an empty one, then the larger text.
        Some(dc) => sc > dc || (sc == dc && {
            let dv = dst.d.get(k).unwrap_or(&Value::Null);
            if is_empty(dv) != is_empty(&sv) { is_empty(dv) } else { canon(&sv) > canon(dv) }
        }),
    };
    if !take { return false; }
    if sv.is_null() { dst.d.remove(k); } else { dst.d.insert(k.into(), sv); }
    dst.c.insert(k.into(), sc.clone());
    true
}

/// Merge `src` into `dst`; `notes` receives conflict copies. Returns true if the visible content changed.
fn merge_row(t: &str, key: &str, dst: &mut MRow, src: &MRow, notes: &mut Vec<(String, MRow)>) -> bool {
    if t == "notes" {
        if let (Some(dc), Some(sc)) = (dst.c.get("body").cloned(), src.c.get("body").cloned()) {
            if dc != sc && !same(get(&dst.d, "body"), get(&src.d, "body")) {
                let (win, lose) = if sc > dc { (src.clone(), dst.clone()) } else { (dst.clone(), src.clone()) };
                let lc = lose.c["body"].clone();
                if !win.h.as_ref().map_or(false, |h| h.contains(&lc)) {
                    let title_src = if lose.d.get("title").map_or(true, |v| v.is_null()) { get(&win.d, "title") } else { get(&lose.d, "title") };
                    let title = format!("{} (conflict copy)", title_src.as_str().unwrap_or(""));
                    let mut copy = MRow::default();
                    for (k, v) in [("book_uid", get(&win.d, "book_uid").clone()), ("title", Value::from(title)), ("body", get(&lose.d, "body").clone()), ("created_at", get(&win.d, "created_at").clone())] {
                        let v = if k == "body" && v.is_null() { Value::from("") } else { v };
                        if v.is_null() { continue; }
                        copy.d.insert(k.into(), v);
                        copy.c.insert(k.into(), lc.clone());
                    }
                    notes.push((conflict_id(key, &lc), copy));
                }
            }
        }
    }
    let before = if visible(dst) { Some(canon_map(&dst.d)) } else { None };
    let mut any = false;
    let keys: Vec<String> = src.c.keys().cloned().collect();
    for k in keys { if merge_field(dst, src, &k) { any = true; } }
    if t == "notes" && (src.h.is_some() || dst.h.is_some()) {
        let body = dst.c.get("body").cloned();
        let mut all: BTreeSet<String> = dst.h.clone().unwrap_or_default().into_iter().collect();
        all.extend(src.h.clone().unwrap_or_default());
        let mut keep: Vec<String> = all.into_iter().filter(|c| body.as_ref().map_or(true, |b| c < b)).collect();
        let skip = keep.len().saturating_sub(HISTORY);
        keep = keep.split_off(skip);
        dst.h = if keep.is_empty() { None } else { Some(keep) };
    }
    let after = if visible(dst) { Some(canon_map(&dst.d)) } else { None };
    any && before != after
}

/// Add conflict copies to the notes table; returns how many were new.
fn add_copies(m: &mut Mirror, copies: Vec<(String, MRow)>, res: Option<&mut MergeResult>) {
    let mut res = res;
    for (id, copy) in copies {
        let notes = m.entry("notes".into()).or_default();
        match notes.get_mut(&id) {
            None => { notes.insert(id.clone(), copy); if let Some(r) = res.as_deref_mut() { r.changed.insert(format!("notes|{id}")); r.conflicts += 1; } }
            Some(existing) => { let mut none = vec![]; if merge_row("notes", &id, existing, &copy, &mut none) { if let Some(r) = res.as_deref_mut() { r.changed.insert(format!("notes|{id}")); } } }
        }
    }
}

/// Union-find over visible books that share a file: each group's canonical uid is its smallest.
fn aliases(ms: &[&Mirror]) -> HashMap<String, String> {
    let mut parent: HashMap<String, String> = HashMap::new();
    fn find(p: &HashMap<String, String>, mut u: String) -> String { while let Some(x) = p.get(&u) { if *x == u { break; } u = x.clone(); } u }
    let mut by_hash: HashMap<String, String> = HashMap::new();
    for m in ms {
        let Some(books) = m.get("books") else { continue };
        for (uid, r) in books {
            if !visible(r) { continue; }
            parent.entry(uid.clone()).or_insert_with(|| uid.clone());
            for (k, v) in &r.d {
                let Some(h) = k.strip_prefix("file:") else { continue };
                if v.is_null() { continue; }
                match by_hash.get(h) {
                    Some(other) => {
                        let (ra, rb) = (find(&parent, other.clone()), find(&parent, uid.clone()));
                        if ra != rb { if ra < rb { parent.insert(rb, ra); } else { parent.insert(ra, rb); } }
                    }
                    None => { by_hash.insert(h.to_string(), uid.clone()); }
                }
            }
        }
    }
    let mut out = HashMap::new();
    for u in parent.keys() { let c = find(&parent, u.clone()); if &c != u { out.insert(u.clone(), c); } }
    out
}

fn rename_refs(v: &Value, map: &HashMap<String, String>) -> Value {
    match v {
        Value::Array(a) => Value::Array(a.iter().map(|x| rename_refs(x, map)).collect()),
        Value::Object(o) => Value::Object(o.iter().map(|(k, x)| {
            let nv = if k == "book_uid" { x.as_str().and_then(|s| map.get(s)).map(|s| Value::from(s.as_str())).unwrap_or_else(|| rename_refs(x, map)) } else { rename_refs(x, map) };
            (k.clone(), nv)
        }).collect()),
        _ => v.clone(),
    }
}

fn canonicalize(m: &mut Mirror, map: &HashMap<String, String>) -> BTreeMap<String, String> {
    let mut renamed = BTreeMap::new();
    if map.is_empty() { return renamed; }
    for t in TABLES {
        let Some(table) = m.get_mut(t) else { continue };
        for r in table.values_mut() {
            if let Some(to) = r.d.get("book_uid").and_then(|v| v.as_str()).and_then(|u| map.get(u)) { r.d.insert("book_uid".into(), Value::from(to.as_str())); }
            for k in ["settings", "days"] {
                if let Some(s) = r.d.get(k).and_then(|v| v.as_str()).filter(|s| s.contains("book_uid")) {
                    if let Ok(j) = serde_json::from_str::<Value>(s) { r.d.insert(k.into(), Value::from(rename_refs(&j, map).to_string())); }
                }
            }
        }
        if !matches!(t, "books" | "progress" | "chats") { continue; }
        let keys: Vec<String> = table.keys().filter(|k| map.contains_key(*k)).cloned().collect();
        for key in keys {
            let to = map[&key].clone();
            let r = table.remove(&key).unwrap();
            let mut none = vec![];
            match table.get_mut(&to) { Some(dst) => { merge_row(t, &to, dst, &r, &mut none); } None => { table.insert(to.clone(), r); } }
            if t == "books" { renamed.insert(key, to); }
        }
    }
    renamed
}

/// Merge `remote` into `local` (mutated).
pub fn merge_mirror(local: &mut Mirror, remote_in: &Mirror) -> MergeResult {
    let mut remote = remote_in.clone();
    for t in TABLES { local.entry(t.to_string()).or_default(); remote.entry(t.to_string()).or_default(); }
    let mut res = MergeResult::default();
    let map = aliases(&[&*local, &remote]);
    res.renamed = canonicalize(local, &map);
    for (from, to) in res.renamed.clone() { res.changed.insert(format!("books|{from}")); res.changed.insert(format!("books|{to}")); }
    canonicalize(&mut remote, &map);
    for t in TABLES {
        let src_table = remote.remove(t).unwrap_or_default();
        for (key, src) in src_table {
            let mut copies = vec![];
            let table = local.get_mut(t).unwrap();
            match table.get_mut(&key) {
                None => { if visible(&src) { res.changed.insert(format!("{t}|{key}")); } table.insert(key, src); }
                Some(dst) => { if merge_row(t, &key, dst, &src, &mut copies) { res.changed.insert(format!("{t}|{key}")); } }
            }
            add_copies(local, copies, Some(&mut res));
        }
    }
    res
}

pub fn observe_all(m: &Mirror, hlc: &mut Hlc) { for t in m.values() { for r in t.values() { for c in r.c.values() { hlc.observe(c); } } } }

// ── Wire format (v1 lists for older apps) ────────────────────────────
fn v1_table(t: &str) -> Option<&'static str> {
    match t { "books" => Some("books"), "collections" => Some("collections"), "annotations" => Some("annotations"), "bookmarks" => Some("bookmarks"), "notes" => Some("notes"), "cards" => Some("cards"), "plans" => Some("study_plans"), _ => None }
}

/// The v1 lists: visible rows with `updated_at`, deletes as tombstones. Keyed by v1 list name.
pub fn to_v1(m: &Mirror) -> BTreeMap<String, Vec<Value>> {
    let mut out: BTreeMap<String, Vec<Value>> = ["books", "collections", "annotations", "bookmarks", "notes", "progress", "cards", "reviews", "tombstones", "plans"].iter().map(|k| (k.to_string(), vec![])).collect();
    for t in TABLES {
        if t == "chats" { continue; }
        let Some(table) = m.get(t) else { continue };
        for (key, r) in table {
            if visible(r) {
                let mut row = assemble(t, key, &r.d);
                row.insert("updated_at".into(), Value::from(clock_iso(&max_clock(r))));
                out.get_mut(t).unwrap().push(Value::Object(row));
            } else if let Some(tbl) = v1_table(t) {
                out.get_mut("tombstones").unwrap().push(serde_json::json!({ "tbl": tbl, "key": key, "deleted_at": clock_iso(r.c.get("_del").map(String::as_str).unwrap_or(ZERO)) }));
            }
        }
    }
    out
}

/// A v1 state (older app) as a mirror: every field dated by its row's `updated_at`.
pub fn from_v1(dev: &str, lists: &[(&str, &Vec<Value>)], tombstones: &[Value]) -> Mirror {
    let mut m = empty_mirror();
    for (t, rows) in lists {
        for row in rows.iter() {
            let Some(row) = row.as_object() else { continue };
            let Some(key) = key_of(t, row) else { continue };
            let c = from_iso(row.get("updated_at").or(row.get("reviewed_at")).and_then(|v| v.as_str()), dev);
            let f = flatten(t, row);
            let mut r = MRow { d: f.clone(), ..Default::default() };
            for (k, v) in &f { r.c.insert(k.clone(), if *t == "books" && BOOK_METADATA.contains(&k.as_str()) && is_empty(v) { ZERO.to_string() } else { c.clone() }); }
            m.get_mut(*t).unwrap().insert(key, r);
        }
    }
    for tb in tombstones {
        let t = match tb["tbl"].as_str() { Some("study_plans") => "plans", Some(x) if v1_table(x).is_some() => x, _ => continue };
        let Some(key) = tb["key"].as_str() else { continue };
        let c = from_iso(tb["deleted_at"].as_str(), dev);
        let r = m.get_mut(t).unwrap().entry(key.to_string()).or_default();
        if r.c.get("_del").map_or(true, |d| &c > d) { r.d.insert("_del".into(), Value::from(1)); r.c.insert("_del".into(), c); }
    }
    m
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Deserialize)]
    struct Case { name: String, local: Mirror, remote: Mirror, expected: Mirror, conflicts: usize }

    fn canon_mirror(m: &Mirror) -> String {
        // Missing and empty tables are the same thing.
        let v: BTreeMap<&String, &Table> = m.iter().filter(|(_, t)| !t.is_empty()).collect();
        canon(&serde_json::to_value(v).unwrap())
    }

    #[test]
    fn merges_exactly_like_the_typescript_twin() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/mobile/sync/__fixtures__/crdt-cases.json");
        let cases: Vec<Case> = serde_json::from_str(&std::fs::read_to_string(path).expect("run the TS tests first (bunx vitest run src/mobile/sync)")).unwrap();
        assert!(cases.len() > 10);
        for c in cases {
            let mut local = c.local.clone();
            let res = merge_mirror(&mut local, &c.remote);
            assert_eq!(canon_mirror(&local), canon_mirror(&c.expected), "case {}", c.name);
            assert_eq!(res.conflicts, c.conflicts, "conflicts in case {}", c.name);
            // And the other way round reaches the same last-writer-wins state.
            let mut again = local.clone();
            merge_mirror(&mut again, &c.remote);
            assert_eq!(canon_mirror(&again), canon_mirror(&local), "idempotent, case {}", c.name);
        }
    }

    #[test]
    fn clocks_and_canon_match_the_ts_format() {
        assert_eq!(clock_at(1_700_000_000_000, 3, "dev"), "1700000000000-0003-dev");
        assert_eq!(from_iso(Some("2026-12-01T09:00:00.000Z"), "d"), clock_at(1_796_115_600_000, 0, "d"));
        assert_eq!(clock_iso("1796115600000-0000-d"), "2026-12-01T09:00:00.000Z");
        let mut h = Hlc::new("a", None);
        let c1 = h.tick_at(100);
        let c2 = h.tick_at(50); // wall clock went backwards
        assert!(c2 > c1);
        h.observe("0000000009999-0000-b");
        assert!(h.tick_at(60) > "0000000009999-0000-b".to_string());
        assert_eq!(canon(&serde_json::json!({"b": 2.0, "a": [1, "x\n"]})), r#"{"a":[1,"x\n"],"b":2}"#);
    }

    #[test]
    fn stamping_and_v1_round_trip() {
        let mut m = empty_mirror();
        let mut live = Live::new();
        let row: Map<String, Value> = serde_json::from_value(serde_json::json!({ "uid": "b1", "title": "T", "authors": "[]", "status": "reading", "favorite": 0, "item_type": "book",
            "files": "[{\"hash\":\"h\",\"format\":\"pdf\",\"name\":\"x.pdf\",\"size\":1}]", "tags": "[{\"name\":\"db\",\"color\":null}]", "collections": "[]", "updated_at": "2026-12-20T00:00:00.000Z" })).unwrap();
        live.entry("books".into()).or_default().insert("b1".into(), row);
        let mut n = 0;
        let mut tick = || { n += 1; clock_at(2_000_000_000_000 + n, 0, "me") };
        assert_eq!(stamp(&mut m, &live, &mut tick, "me", &StampOptions { migrating: true, keep: None }), 1);
        let b = &m["books"]["b1"];
        assert_eq!(b.c["authors"], ZERO); // empty metadata never beats a real value
        assert_eq!(b.c["status"], from_iso(Some("2026-12-20T00:00:00.000Z"), "me"));
        assert_eq!(b.d["tag:db"], Value::from(""));
        // Nothing changed: nothing stamped.
        let mut tick2 = || clock_at(3_000_000_000_000, 0, "me");
        assert_eq!(stamp(&mut m, &live, &mut tick2, "me", &StampOptions::default()), 0);
        // Deleted locally: `_del`.
        live.get_mut("books").unwrap().clear();
        assert_eq!(stamp(&mut m, &live, &mut tick2, "me", &StampOptions::default()), 1);
        assert!(!visible(&m["books"]["b1"]));
        let v1 = to_v1(&m);
        assert_eq!(v1["tombstones"][0]["tbl"], "books");
    }
}
