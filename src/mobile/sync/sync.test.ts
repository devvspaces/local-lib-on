// Interop with the desktop's sync files. Fixtures come from the Rust side:
//   cd src-tauri && cargo test export_mobile_fixtures -- --ignored
// (desktop-state.json is what a v1 desktop publishes, desktop-state-v2.json a v2 one.)
// This suite also writes __fixtures__/phone-state.json, which `cloudsync::tests::merges_phone_state_fixture` merges back.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { open, seal, unlock, type CryptoHeader } from "./crypto";
import { emptyMirror, Hlc, type StateV2 } from "./crdt";
import { publishState, recordDelete, syncLocal } from "./local";
import { emptyData, type Data } from "./types";

const FX = join(__dirname, "__fixtures__");
const read = (f: string) => new Uint8Array(readFileSync(join(FX, f)));
const desktop = (v2 = false): StateV2 => JSON.parse(readFileSync(join(FX, v2 ? "desktop-state-v2.json" : "desktop-state.json"), "utf8"));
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

/** A phone: its tables, mirror and clock, syncing with the given device states. */
function phone(d: Data = emptyData()) {
  const p = { d, m: emptyMirror(), hlc: new Hlc("phone01"), fresh: true };
  return {
    ...p,
    sync(...remotes: StateV2[]) { const r = syncLocal(p.d, p.m, p.hlc, "phone01", remotes, p.fresh); p.fresh = false; return r; },
    publish() { return publishState("phone01", "iPhone", p.m, p.hlc.last); },
  };
}

describe("sync v2 with the desktop", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2027-06-01T12:00:00.000Z")); });
  afterEach(() => { vi.useRealTimers(); });

  for (const v2 of [false, true]) {
    it(`takes in a ${v2 ? "v2" : "v1"} desktop's state`, () => {
      const ph = phone();
      const st = desktop(v2);
      const r = ph.sync(st);
      const d = ph.d;
      const uid = st.books[0].uid as string;
      expect(d.books[uid]).toMatchObject({ title: "Shared Book", authors: '["Ada Lovelace"]' });
      expect(JSON.parse(d.books[uid].collections as string)).toEqual([st.collections[0].uid]);
      expect(d.annotations["ann-1"].comment).toBe("from desktop");
      expect(d.annotations["ann-gone"]).toBeUndefined();
      expect(d.bookmarks["bm-1"].label).toBe("Chapter 2");
      expect(d.notes["note-1"].body).toBe("desktop body");
      expect(d.progress[uid].percent).toBe(0.42);
      expect(d.cards["card-1"].annotation_id).toBe("ann-1");
      expect(Object.keys(d.reviews)).toHaveLength(1);
      expect(r.bookUids.has(uid)).toBe(true);
      // Again: nothing to do, nothing to publish.
      const again = ph.sync(st);
      expect([again.applied, again.deleted, again.modified]).toEqual([0, 0, false]);
    });
  }

  it("repairs 'Unknown author' on a phone upgrading from v1 (its row was newer, with empty authors)", () => {
    const st = desktop();
    const uid = st.books[0].uid as string;
    const d = emptyData();
    d.books[uid] = { ...st.books[0], authors: "[]", status: "reading", updated_at: "2027-05-01T00:00:00.000Z" };
    const ph = phone(d);
    ph.sync(st);
    expect(d.books[uid]).toMatchObject({ authors: '["Ada Lovelace"]', status: "reading" });
  });

  it("v1 deletions recorded on the phone still apply after the upgrade", () => {
    const st = desktop();
    const d = emptyData();
    d.tombstones["annotations|ann-1"] = { tbl: "annotations", key: "ann-1", deleted_at: "2027-05-01T00:00:00.000Z" };
    const ph = phone(d);
    ph.sync(st);
    expect(d.annotations["ann-1"]).toBeUndefined();
    expect(d.tombstones).toEqual({});
  });

  it("publishes in the desktop's shape (writes phone-state.json for the Rust test)", () => {
    const st = desktop(true);
    const ph = phone();
    ph.sync(st);
    const d = ph.d;
    const uid = st.books[0].uid as string;
    vi.setSystemTime(new Date("2027-06-01T12:05:00.000Z"));
    // What the phone's webApi does for: edit a highlight, add one, read on, review a card, delete a bookmark.
    d.annotations["ann-1"].comment = "edited on phone";
    d.annotations["ann-phone"] = { id: "ann-phone", book_uid: uid, kind: "highlight", color: "#5fb236", anchor: JSON.stringify({ cfi: "epubcfi(/6/12!/4/2,/1:0,/1:5)" }), page_label: null, text: "phone", comment: null, tags: "[]", style: null, created_at: "2027-06-01T12:05:00.000Z" };
    d.progress[uid] = { book_uid: uid, locator: JSON.stringify({ cfi: "epubcfi(/6/12)" }), percent: 0.77, settings: null };
    d.cards["card-1"].is_new = 0;
    d.reviews["card-1|2027-06-01T12:05:00.000Z"] = { card_id: "card-1", rating: 4, reviewed_at: "2027-06-01T12:05:00.000Z", seconds: 3 };
    recordDelete(d, "bookmarks", "bm-1");
    const r = ph.sync();
    expect(r.stamped).toBe(5);
    const out = ph.publish();
    expect(out.format).toBe(2);
    expect(Object.keys(out.books[0]).sort()).toEqual(Object.keys(st.books[0]).sort());
    expect(Object.keys(out.annotations[0]).sort()).toEqual(Object.keys(st.annotations[0]).sort());
    expect(Object.keys(out.cards[0]).sort()).toEqual(Object.keys(st.cards[0]).sort());
    expect(out.tombstones).toContainEqual(expect.objectContaining({ tbl: "bookmarks", key: "bm-1" }));
    writeFileSync(join(FX, "phone-state.json"), JSON.stringify(out, null, 2));

    // The desktop merging this back and publishing changes nothing on the phone.
    const back = ph.sync(out);
    expect([back.applied, back.deleted, back.modified]).toEqual([0, 0, false]);
  });
});
