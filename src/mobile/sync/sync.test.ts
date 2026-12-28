// Interop with the desktop sync format. Fixtures come from the Rust side:
//   cd src-tauri && cargo test export_mobile_fixtures -- --ignored
// This suite also writes __fixtures__/phone-state.json, which `cloudsync::tests::merges_phone_state_fixture` merges back.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { open, seal, unlock, type CryptoHeader } from "./crypto";
import { exportState, merge, recordDelete } from "./merge";
import { emptyData, type State, type SyncReport } from "./types";

const FX = join(__dirname, "__fixtures__");
const read = (f: string) => new Uint8Array(readFileSync(join(FX, f)));
const desktop = (): State => JSON.parse(readFileSync(join(FX, "desktop-state.json"), "utf8"));
const report = (): SyncReport => ({ pulled_devices: 0, applied: 0, deleted: 0, conflicts: 0, files_down: 0, at: "" });
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

describe("crypto (matches src-tauri/src/crypto.rs)", () => {
  const header: CryptoHeader = JSON.parse(readFileSync(join(FX, "crypto.json"), "utf8"));

  it("derives the desktop's key and opens a desktop-sealed file", async () => {
    const key = await unlock(header, "correct horse battery staple");
    expect(hex(key)).toBe(readFileSync(join(FX, "key.hex"), "utf8").trim());
    expect(new TextDecoder().decode(open(key, read("desktop-state.sealed")))).toBe(readFileSync(join(FX, "desktop-state.json"), "utf8"));
  }, 30_000);

  it("rejects a wrong passphrase and tampered data", async () => {
    await expect(unlock(header, "wrong")).rejects.toThrow(/passphrase/);
    const key = await unlock(header, "correct horse battery staple");
    const sealed = seal(key, new TextEncoder().encode("phone state"));
    expect(new TextDecoder().decode(open(key, sealed))).toBe("phone state");
    sealed[sealed.length - 1] ^= 1;
    expect(() => open(key, sealed)).toThrow();
  }, 30_000);
});

describe("merge (port of cloudsync::merge)", () => {
  it("takes in a desktop state", () => {
    const d = emptyData();
    const st = desktop();
    merge(d, st, null, report());
    const uid = st.books[0].uid as string;
    expect(d.books[uid].title).toBe("Shared Book");
    expect(JSON.parse(d.books[uid].collections as string)).toEqual([st.collections[0].uid]);
    expect(d.annotations["ann-1"].comment).toBe("from desktop");
    expect(d.annotations["ann-gone"]).toBeUndefined();
    expect(d.tombstones["annotations|ann-gone"]).toBeDefined();
    expect(d.bookmarks["bm-1"].label).toBe("Chapter 2");
    expect(d.notes["note-1"].body).toBe("desktop body");
    expect(d.progress[uid].percent).toBe(0.42);
    expect(d.cards["card-1"].annotation_id).toBe("ann-1");
    expect(Object.keys(d.reviews)).toHaveLength(1);
  });

  it("is last-writer-wins and ignores older copies", () => {
    const d = emptyData();
    const st = desktop();
    merge(d, st, null, report());
    d.annotations["ann-1"].comment = "newer here";
    d.annotations["ann-1"].updated_at = "2999-01-01T00:00:00.000Z";
    const r = report();
    merge(d, st, null, r);
    expect(d.annotations["ann-1"].comment).toBe("newer here");
  });

  it("keeps a row changed after its tombstone", () => {
    const d = emptyData();
    const st = desktop();
    merge(d, st, null, report());
    d.notes["note-1"].updated_at = "2999-01-01T00:00:00.000Z";
    merge(d, { ...st, tombstones: [{ tbl: "notes", key: "note-1", deleted_at: "2027-01-01T00:00:00.000Z" }] }, null, report());
    expect(d.notes["note-1"]).toBeDefined();
    merge(d, { ...st, tombstones: [{ tbl: "notes", key: "note-1", deleted_at: "3000-01-01T00:00:00.000Z" }] }, null, report());
    expect(d.notes["note-1"]).toBeUndefined();
  });

  it("keeps both copies of a note edited on both sides", () => {
    const d = emptyData();
    const st = desktop();
    merge(d, st, null, report());
    const since = "2000-01-01T00:00:00.000Z";
    d.notes["note-1"] = { ...d.notes["note-1"], body: "phone edit", updated_at: "2998-01-01T00:00:00.000Z" };
    const r = report();
    merge(d, { ...st, notes: [{ ...st.notes[0], body: "desktop edit", updated_at: "2999-01-01T00:00:00.000Z" }] }, since, r);
    expect(r.conflicts).toBe(1);
    expect(d.notes["note-1"].body).toBe("phone edit");
    const copy = Object.values(d.notes).find((n) => String(n.title).includes("conflict copy from Test Mac"));
    expect(copy?.body).toBe("desktop edit");
  });

  it("adopts another device's uid for the same file, carrying rows along", () => {
    const d = emptyData();
    const st = desktop();
    merge(d, st, null, report());
    const oldUid = st.books[0].uid as string;
    const other: State = { ...st, device_id: "other", books: [{ ...st.books[0], uid: "uid-from-ipad", title: "Shared Book (iPad)", updated_at: "2000-01-01T00:00:00.000Z" }], annotations: [], bookmarks: [], notes: [], progress: [], cards: [], reviews: [], tombstones: [], collections: [] };
    merge(d, other, null, report());
    expect(d.books[oldUid]).toBeUndefined();
    expect(d.books["uid-from-ipad"].title).toBe("Shared Book (iPad)");
    expect(d.annotations["ann-1"].book_uid).toBe("uid-from-ipad");
    expect(d.progress["uid-from-ipad"]).toBeDefined();
  });

  it("exports in the desktop's shape (writes phone-state.json for the Rust test)", () => {
    const d = emptyData();
    const st = desktop();
    merge(d, st, null, report());
    const uid = st.books[0].uid as string;
    const t = "2999-06-01T12:00:00.000Z";
    // What the phone's webApi does for: edit a highlight, add one, read on, review a card, delete a bookmark.
    Object.assign(d.annotations["ann-1"], { comment: "edited on phone", updated_at: t });
    d.annotations["ann-phone"] = { id: "ann-phone", book_uid: uid, kind: "highlight", color: "#5fb236", anchor: JSON.stringify({ cfi: "epubcfi(/6/12!/4/2,/1:0,/1:5)" }), page_label: null, text: "phone", comment: null, tags: "[]", style: null, created_at: t, updated_at: t };
    d.progress[uid] = { book_uid: uid, locator: JSON.stringify({ cfi: "epubcfi(/6/12)" }), percent: 0.77, settings: null, updated_at: t };
    Object.assign(d.cards["card-1"], { is_new: 0, updated_at: t });
    d.reviews[`card-1|${t}`] = { card_id: "card-1", rating: 4, reviewed_at: t, seconds: 3 };
    recordDelete(d, "bookmarks", "bm-1");
    d.tombstones["bookmarks|bm-1"].deleted_at = t;

    const out = exportState(d, "phone01", "iPhone");
    expect(Object.keys(out.books[0]).sort()).toEqual(Object.keys(st.books[0]).sort());
    expect(Object.keys(out.annotations[0]).sort()).toEqual(Object.keys(st.annotations[0]).sort());
    expect(Object.keys(out.cards[0]).sort()).toEqual(Object.keys(st.cards[0]).sort());
    writeFileSync(join(FX, "phone-state.json"), JSON.stringify({ ...out, exported_at: t }, null, 2)); // stable file across runs

    // And merging our own export back is a no-op.
    const again = report();
    merge(d, out, null, again);
    expect(again.applied).toBe(0);
  });
});
