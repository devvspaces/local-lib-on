// Sync v2 (state-based CRDT). Property tests simulate devices editing offline with skewed clocks and syncing in
// random orders; they must always end up identical. Also writes __fixtures__/crdt-cases.json for the Rust twin
// (src-tauri/src/crdt.rs), which must produce exactly the same merges.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import {
  Hlc, ZERO, canon, emptyMirror, fromIso, fromV1, mergeMirror, observeAll, project, remoteMirror, stamp, toV1, visible,
  type Live, type Mirror, type Row, type StateV2,
} from "./crdt";

// Reproducible runs in CI; set FC_SEED to explore other cases locally.
beforeAll(() => { fc.configureGlobal({ seed: Number(process.env.FC_SEED ?? 424242) }); });

const T0 = Date.parse("2026-12-01T09:00:00.000Z");
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** A device: its live tables (what the app shows), its mirror, its clock, and how wrong its wall clock is. */
class Device {
  live: Live = { books: {}, collections: {}, annotations: {}, bookmarks: {}, notes: {}, progress: {}, cards: {}, plans: {}, reviews: {}, chats: {} };
  mirror = emptyMirror();
  hlc: Hlc;
  time = T0;
  published: Mirror = emptyMirror();
  constructor(public id: string, public skew = 0) { this.hlc = new Hlc(id); }
  now() { return this.time + this.skew; }
  /** Stamp local edits, merge another device's published mirror, show the result, publish ours. */
  syncWith(other: Device) {
    other.publish(); // the other device's latest sync
    this.publish();
    observeAll(other.published, this.hlc);
    const res = mergeMirror(this.mirror, other.published);
    project(this.mirror, this.live, Object.keys(res.renamed).length ? undefined : res.changed);
    this.publish();
    return res;
  }
  publish() {
    const tick = this.hlc.tick.bind(this.hlc);
    this.hlc.tick = () => tick(this.now());
    stamp(this.mirror, this.live, this.hlc, this.id);
    this.hlc.tick = tick;
    this.published = clone(this.mirror);
  }
  view() { const l: Live = {}; project(this.mirror, l); return canon(l); }
}

const BOOKS = ["b1", "b2"];
const book = (uid: string, extra: Row = {}): Row => ({ uid, title: `Book ${uid}`, authors: '["A"]', status: "unread", favorite: 0, item_type: "book", files: JSON.stringify([{ hash: `h-${uid}`, format: "pdf", name: `${uid}.pdf`, size: 1 }]), tags: "[]", collections: "[]", ...extra });

/** Random edits a device can make. */
type Op =
  | { k: "ann"; id: number; book: number; color: number }
  | { k: "color"; id: number; color: number }
  | { k: "comment"; id: number; text: string }
  | { k: "delAnn"; id: number }
  | { k: "status"; book: number; status: number }
  | { k: "tag"; book: number; tag: number; on: boolean }
  | { k: "note"; id: number; text: string }
  | { k: "delNote"; id: number }
  | { k: "progress"; book: number; percent: number }
  | { k: "review"; card: number };
const COLORS = ["#ffd400", "#ff6b6b", "#5fb0ff"];
const STATUSES = ["unread", "reading", "finished"];
const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ k: fc.constant("ann" as const), id: fc.nat(5), book: fc.nat(1), color: fc.nat(2) }),
  fc.record({ k: fc.constant("color" as const), id: fc.nat(5), color: fc.nat(2) }),
  fc.record({ k: fc.constant("comment" as const), id: fc.nat(5), text: fc.string({ maxLength: 6 }) }),
  fc.record({ k: fc.constant("delAnn" as const), id: fc.nat(5) }),
  fc.record({ k: fc.constant("status" as const), book: fc.nat(1), status: fc.nat(2) }),
  fc.record({ k: fc.constant("tag" as const), book: fc.nat(1), tag: fc.nat(2), on: fc.boolean() }),
  fc.record({ k: fc.constant("note" as const), id: fc.nat(2), text: fc.string({ maxLength: 8 }) }),
  fc.record({ k: fc.constant("delNote" as const), id: fc.nat(2) }),
  fc.record({ k: fc.constant("progress" as const), book: fc.nat(1), percent: fc.double({ min: 0, max: 1, noNaN: true }) }),
  fc.record({ k: fc.constant("review" as const), card: fc.nat(2) }),
);

function apply(d: Device, op: Op, at = d.now()) {
  const L = d.live as Required<Live>;
  const iso = new Date(at).toISOString();
  switch (op.k) {
    case "ann": { const id = `a${op.id}`; if (!L.annotations[id]) L.annotations[id] = { id, book_uid: BOOKS[op.book], kind: "highlight", color: COLORS[op.color], anchor: '{"page":1}', tags: "[]", created_at: iso }; break; }
    case "color": { const a = L.annotations[`a${op.id}`]; if (a) a.color = COLORS[op.color]; break; }
    case "comment": { const a = L.annotations[`a${op.id}`]; if (a) a.comment = op.text; break; }
    case "delAnn": delete L.annotations[`a${op.id}`]; break;
    case "status": { const b = L.books[BOOKS[op.book]]; if (b) b.status = STATUSES[op.status]; break; }
    case "tag": {
      const b = L.books[BOOKS[op.book]];
      if (!b) break;
      const tags = (JSON.parse(b.tags as string) as { name: string; color: string | null }[]).filter((t) => t.name !== `t${op.tag}`);
      if (op.on) tags.push({ name: `t${op.tag}`, color: null });
      b.tags = JSON.stringify(tags);
      break;
    }
    case "note": { const id = `n${op.id}`; L.notes[id] = { ...(L.notes[id] ?? { id, title: `Note ${op.id}`, created_at: iso }), body: op.text }; break; }
    case "delNote": delete L.notes[`n${op.id}`]; break;
    case "progress": { const u = BOOKS[op.book]; if (L.books[u]) L.progress[u] = { book_uid: u, locator: `{"page":${Math.round(op.percent * 100)}}`, percent: op.percent, settings: null }; break; }
    case "review": L.reviews[`c${op.card}|${iso}`] = { card_id: `c${op.card}`, rating: 3, reviewed_at: iso, seconds: 5 }; break;
  }
}

/** Devices start from one shared library (as after a first full sync). */
function devices(n: number, skews: number[]): Device[] {
  const ds = Array.from({ length: n }, (_, i) => new Device(`dev${i}`, skews[i] ?? 0));
  for (const u of BOOKS) ds[0].live.books![u] = book(u);
  for (const d of ds.slice(1)) d.syncWith(ds[0]);
  for (const d of ds) if (!Object.keys(d.live.books!).length) throw new Error("setup: library not shared");
  return ds;
}

function gossip(ds: Device[]) {
  for (let round = 0; round < 3; round++) for (const a of ds) for (const b of ds) if (a !== b) a.syncWith(b);
}

type Step = { dev: number; op: Op } | { dev: number; syncWith: number } | { dev: number; wait: number };
const stepArb = (n: number): fc.Arbitrary<Step> => fc.oneof(
  { weight: 6, arbitrary: fc.record({ dev: fc.nat(n - 1), op: opArb }) },
  { weight: 2, arbitrary: fc.record({ dev: fc.nat(n - 1), syncWith: fc.nat(n - 1) }) },
  { weight: 2, arbitrary: fc.record({ dev: fc.nat(n - 1), wait: fc.integer({ min: 0, max: 5000 }) }) },
);
const scenario = fc.integer({ min: 2, max: 4 }).chain((n) => fc.record({
  n: fc.constant(n),
  skews: fc.array(fc.integer({ min: -3_600_000, max: 3_600_000 }), { minLength: n, maxLength: n }),
  steps: fc.array(stepArb(n), { maxLength: 60 }),
}));

function run({ n, skews, steps }: { n: number; skews: number[]; steps: Step[] }) {
  const ds = devices(n, skews);
  for (const s of steps) {
    const d = ds[s.dev];
    d.time += 7;
    if ("op" in s) apply(d, s.op);
    else if ("wait" in s) d.time += s.wait;
    else if (s.syncWith !== s.dev) d.syncWith(ds[s.syncWith]);
  }
  return ds;
}

describe("sync v2: convergence (property tests)", () => {
  it("devices that edit offline with skewed clocks and sync in any order end up identical", () => {
    fc.assert(fc.property(scenario, (sc) => {
      const ds = run(sc);
      gossip(ds);
      const views = ds.map((d) => d.view());
      for (const v of views) expect(v).toBe(views[0]);
      const mirrors = ds.map((d) => canon(d.mirror));
      for (const m of mirrors) expect(m).toBe(mirrors[0]);
    }), { numRuns: 300 });
  });

  it("merge is idempotent, commutative and associative", () => {
    fc.assert(fc.property(scenario, (sc) => {
      const ds = run(sc);
      for (const d of ds) d.publish();
      const [a, b, c] = [ds[0].published, ds[1].published, ds[ds.length - 1].published];
      const m = (x: Mirror, y: Mirror) => { const out = clone(x); mergeMirror(out, y); return out; };
      expect(canon(m(a, a))).toBe(canon(a));
      expect(canon(m(m(a, b), b))).toBe(canon(m(a, b)));
      expect(core(m(a, b))).toBe(core(m(b, a)));
      expect(core(m(m(a, b), c))).toBe(core(m(a, m(b, c))));
    }), { numRuns: 300 });
  });

  it("converges after a long divergence (hundreds of edits on each side, then one sync each way)", () => {
    fc.assert(fc.property(fc.array(opArb, { minLength: 200, maxLength: 300 }), fc.array(opArb, { minLength: 200, maxLength: 300 }), (opsA, opsB) => {
      const [a, b] = devices(2, [0, -600_000]);
      opsA.forEach((op) => { a.time += 1000; apply(a, op); });
      opsB.forEach((op) => { b.time += 1000; apply(b, op); });
      a.syncWith(b); b.syncWith(a); a.syncWith(b);
      expect(a.view()).toBe(b.view());
    }), { numRuns: 40 });
  });
});

describe("sync v2: semantics (property tests)", () => {
  it("with no concurrency (every edit synced to all before the next), every device equals a single device that made all the edits", () => {
    fc.assert(fc.property(fc.integer({ min: 2, max: 3 }), fc.array(fc.tuple(fc.nat(2), opArb), { maxLength: 40 }), fc.array(fc.integer({ min: -3_600_000, max: 3_600_000 }), { minLength: 3, maxLength: 3 }), (n, ops, skews) => {
      const ds = devices(n, skews);
      const ref = devices(1, [0])[0];
      for (const [who, op] of ops) {
        const d = ds[who % n];
        for (const x of [...ds, ref]) x.time += 1000;
        apply(d, op); apply(ref, op, d.now());
        for (const o of ds) if (o !== d) o.syncWith(d);
      }
      for (const d of ds) { const l: Live = {}; project(d.mirror, l); expect(canon(stripTimes(l))).toBe(canon(stripTimes(ref.live))); }
    }), { numRuns: 200 });
  });

  it("concurrent note edits: the LWW core commutes and all devices agree, conflict copies included", () => {
    const noteOp = fc.record({ k: fc.constant("note" as const), id: fc.nat(1), text: fc.string({ minLength: 1, maxLength: 4 }) });
    const steps = fc.array(fc.oneof(fc.record({ dev: fc.nat(2), op: noteOp as fc.Arbitrary<Op> }), fc.record({ dev: fc.nat(2), syncWith: fc.nat(2) })), { minLength: 5, maxLength: 40 });
    fc.assert(fc.property(steps, (st) => {
      const ds = run({ n: 3, skews: [0, 500, -500], steps: st as Step[] });
      for (const d of ds) d.publish();
      const [a, b] = ds.map((d) => d.published);
      const m = (x: Mirror, y: Mirror) => { const out = clone(x); mergeMirror(out, y); return out; };
      expect(core(m(a, b))).toBe(core(m(b, a)));
      gossip(ds);
      expect(ds[0].view()).toBe(ds[1].view());
      expect(ds[1].view()).toBe(ds[2].view());
    }), { numRuns: 300 });
  });
});

/**
 * The last-writer-wins core, which is a true semilattice (idempotent, commutative, associative). Conflict copies
 * are left out: a copy is made when a device holds both concurrent versions at once, so *which* merge makes it
 * depends on the order; once made it spreads like any row, so devices still agree (the gossip tests check that).
 */
function core(x: Mirror) {
  const y = clone(x);
  for (const [k, r] of Object.entries(y.notes)) { if (k.includes("~")) delete y.notes[k]; else delete r.h; }
  return canon(y);
}

/** Live rows without the display-only `updated_at` and with absent ≡ null (projection fills every column). */
function stripTimes(l: Live) {
  const out: Record<string, Record<string, Record<string, unknown>>> = {};
  for (const [t, rows] of Object.entries(l)) {
    out[t] = {};
    for (const [k, r] of Object.entries(rows ?? {})) {
      out[t][k] = Object.fromEntries(Object.entries(r).filter(([f, v]) => f !== "updated_at" && v !== null && v !== undefined).map(([f, v]) =>
        // Element lists are sets: compare them sorted.
        t === "books" && ["tags", "files", "collections"].includes(f) ? [f, (JSON.parse(v as string) as unknown[]).map((x) => canon(x)).sort()] : [f, v]));
    }
  }
  return out;
}

describe("sync v2: specific cases", () => {
  const two = (skewB = 0) => devices(2, [0, skewB]);

  it("edits to different fields of one row both survive (whole-row LWW lost one)", () => {
    const [a, b] = two();
    a.live.annotations!.x = { id: "x", book_uid: "b1", kind: "highlight", color: "#ffd400", anchor: "{}", tags: "[]" };
    b.syncWith(a); a.syncWith(b);
    a.time += 10; a.live.annotations!.x.color = "#ff6b6b";
    b.time += 20; b.live.annotations!.x.comment = "my note";
    a.syncWith(b); b.syncWith(a);
    for (const d of [a, b]) expect(d.live.annotations!.x).toMatchObject({ color: "#ff6b6b", comment: "my note" });
  });

  it("an edit made after seeing another device's edit wins, even with a slow clock", () => {
    const [a, b] = two(-3_600_000); // b's clock is an hour behind
    a.live.books!.b1.status = "reading";
    b.syncWith(a);
    b.time += 1; b.live.books!.b1.status = "finished"; // made after seeing a's, at an earlier wall time
    a.syncWith(b);
    expect(a.live.books!.b1.status).toBe("finished");
  });

  it("the phone opening a book doesn't erase metadata the desktop added (the 'Unknown author' bug)", () => {
    const [desk, phone] = two();
    phone.time += 100; phone.live.books!.b1.status = "reading"; // phone opens it: v1 bumped the whole row
    desk.time += 50; desk.live.books!.b1.authors = '["Martin Kleppmann"]'; desk.live.books!.b1.year = 2017; // enrichment
    phone.syncWith(desk); desk.syncWith(phone);
    for (const d of [desk, phone]) expect(d.live.books!.b1).toMatchObject({ authors: '["Martin Kleppmann"]', year: 2017, status: "reading" });
  });

  it("tags added and removed on different devices merge both ways", () => {
    const [a, b] = two();
    a.live.books!.b1.tags = JSON.stringify([{ name: "db", color: null }, { name: "old", color: null }]);
    b.syncWith(a); a.syncWith(b);
    a.live.books!.b1.tags = JSON.stringify([{ name: "db", color: null }, { name: "old", color: null }, { name: "new", color: null }]);
    b.live.books!.b1.tags = JSON.stringify([{ name: "db", color: null }]);
    a.syncWith(b); b.syncWith(a);
    for (const d of [a, b]) expect(JSON.parse(d.live.books!.b1.tags as string).map((t: { name: string }) => t.name).sort()).toEqual(["db", "new"]);
  });

  it("a delete beats older edits; an edit made after the delete (unseen) brings the row back", () => {
    const [a, b] = two();
    a.live.annotations!.x = { id: "x", book_uid: "b1", kind: "highlight", color: "#ffd400", anchor: "{}", tags: "[]" };
    b.syncWith(a);
    b.time += 10; b.live.annotations!.x.color = "#5fb0ff";
    b.publish();
    a.time += 20; delete a.live.annotations!.x;
    a.syncWith(b); b.syncWith(a);
    for (const d of [a, b]) expect(d.live.annotations!.x).toBeUndefined();
    b.time += 30; delete b.live.annotations!.x; b.live.annotations!.y = { id: "y", book_uid: "b1", kind: "note", anchor: "{}", tags: "[]" };
    // c never saw the delete and edits x afterwards
    const c = new Device("dev9");
    c.time = a.time + 100;
    c.mirror = clone(a.published); c.mirror.annotations.x = clone(b.mirror.annotations.x); c.mirror.annotations.x.d._del = 0;
    c.mirror.annotations.x.c._del = ZERO; project(c.mirror, c.live);
    c.live.annotations!.x = { ...c.live.annotations!.x, comment: "still here" };
    c.publish();
    a.syncWith(c);
    expect(a.live.annotations!.x?.comment).toBe("still here");
  });

  it("note bodies edited on both devices keep both: the older becomes a conflict copy, on every device", () => {
    const [a, b] = two();
    a.live.notes!.n = { id: "n", title: "Plan", body: "v1" };
    b.syncWith(a); a.syncWith(b);
    a.time += 10; a.live.notes!.n.body = "edited on A";
    b.time += 20; b.live.notes!.n.body = "edited on B";
    const r = a.syncWith(b); b.syncWith(a);
    expect(r.conflicts).toBe(1);
    for (const d of [a, b]) {
      const notes = Object.values(d.live.notes!);
      expect(d.live.notes!.n.body).toBe("edited on B");
      expect(notes.find((x) => x.id !== "n")).toMatchObject({ body: "edited on A", title: "Plan (conflict copy)" });
    }
    expect(a.view()).toBe(b.view());
  });

  it("sequential note edits (each device saw the last) make no conflict copy", () => {
    const [a, b] = two();
    a.live.notes!.n = { id: "n", title: "Plan", body: "v1" };
    b.syncWith(a);
    for (let i = 0; i < 5; i++) {
      a.time += 10; a.live.notes!.n.body = `a${i}`; b.syncWith(a);
      b.time += 10; b.live.notes!.n.body = `b${i}`; a.syncWith(b);
    }
    for (const d of [a, b]) { expect(Object.keys(d.live.notes!)).toEqual(["n"]); expect(d.live.notes!.n.body).toBe("b4"); }
  });

  it("two uids for the same file become one book (the smaller uid) on both devices", () => {
    const a = new Device("devA"), b = new Device("devB");
    a.live.books!.zzz = book("zzz", { files: JSON.stringify([{ hash: "same", format: "epub", name: "x.epub", size: 1 }]) });
    a.live.annotations!.x = { id: "x", book_uid: "zzz", kind: "highlight", anchor: "{}", tags: "[]" };
    b.live.books!.aaa = book("aaa", { files: JSON.stringify([{ hash: "same", format: "epub", name: "x.epub", size: 1 }]), status: "reading" });
    a.syncWith(b); b.syncWith(a); a.syncWith(b);
    for (const d of [a, b]) {
      expect(Object.keys(d.live.books!)).toEqual(["aaa"]);
      expect(d.live.annotations!.x.book_uid).toBe("aaa");
    }
    expect(a.view()).toBe(b.view());
  });

  it("files are add-only: a device without the file doesn't erase the other's reference to it", () => {
    const [a, b] = two();
    b.live.books!.b1.files = "[]"; // like a desktop that hasn't downloaded the file
    a.live.books!.b1.files = JSON.stringify([{ hash: "h-b1", format: "pdf", name: "b1.pdf", size: 1 }, { hash: "h-new", format: "epub", name: "b1.epub", size: 2 }]);
    b.syncWith(a); a.syncWith(b);
    expect(JSON.parse(a.live.books!.b1.files as string).map((f: { hash: string }) => f.hash)).toEqual(["h-b1", "h-new"]);
  });

  it("a never-identified copy yields its metadata to an identified one, whichever stamped later", () => {
    const a = new Device("devA"), b = new Device("devB");
    a.live.books!.u1 = book("u1", { title: "Designing Data-Intensive Applications", authors: '["Martin Kleppmann"]', metadata_source: "Open Library" });
    a.syncWith(b);
    b.time += 60_000; // b imports the same file later, title from the filename
    b.live.books!.u2 = book("u2", { title: "ddia_final(1)", authors: "[]", files: JSON.stringify([{ hash: "h-u1", format: "pdf", name: "u1.pdf", size: 1 }]) });
    b.syncWith(a); a.syncWith(b);
    for (const d of [a, b]) expect(d.live.books!.u1).toMatchObject({ title: "Designing Data-Intensive Applications", authors: '["Martin Kleppmann"]' });
    expect(a.view()).toBe(b.view());
  });

  it("on equal clocks a value beats an empty one", () => {
    const a = new Device("devA"), b = new Device("devB");
    a.live.books!.u1 = book("u1", { authors: "[]" });
    b.live.books!.u1 = book("u1", { authors: '["Ada"]' });
    a.syncWith(b); b.syncWith(a);
    for (const d of [a, b]) expect(d.live.books!.u1.authors).toBe('["Ada"]');
  });

  it("is quiet: syncing with nothing new changes nothing and makes no new clocks", () => {
    const [a, b] = two();
    a.syncWith(b);
    const before = canon(a.mirror);
    a.syncWith(b); a.syncWith(b);
    expect(canon(a.mirror)).toBe(before);
  });
});

describe("sync v2: compatibility with v1 files (older apps)", () => {
  const v1: StateV2 = {
    device_id: "old", device_name: "Old Mac", exported_at: "2026-12-01T10:00:00.000Z",
    books: [book("b1", { authors: '["Real Author"]', updated_at: "2026-12-01T09:00:00.000Z" })],
    collections: [], bookmarks: [], notes: [], cards: [], reviews: [], plans: [],
    annotations: [{ id: "a1", book_uid: "b1", kind: "highlight", color: "#ffd400", anchor: "{}", tags: "[]", updated_at: "2026-12-01T09:30:00.000Z" }],
    progress: [{ book_uid: "b1", locator: '{"page":3}', percent: 0.1, settings: null, updated_at: "2026-12-01T09:40:00.000Z" }],
    tombstones: [{ tbl: "annotations", key: "a2", deleted_at: "2026-12-01T09:50:00.000Z" }],
  };

  it("reads a v1 file: rows dated by updated_at, tombstones as deletes", () => {
    const m = remoteMirror(v1);
    expect(m.annotations.a1.c.color).toBe(fromIso("2026-12-01T09:30:00.000Z", "old"));
    expect(visible(m.annotations.a2)).toBe(false);
    expect(m.books.b1.d["file:h-b1"]).toBeTruthy();
  });

  it("round-trips through the v1 lists older apps read", () => {
    const m = fromV1(v1);
    const back = toV1(m);
    expect(back.books[0]).toMatchObject({ uid: "b1", authors: '["Real Author"]', updated_at: "2026-12-01T09:00:00.000Z" });
    expect(back.tombstones).toEqual([{ tbl: "annotations", key: "a2", deleted_at: "2026-12-01T09:50:00.000Z" }]);
    expect(back.progress[0]).toMatchObject({ book_uid: "b1", percent: 0.1, locator: '{"page":3}' });
  });

  it("first v2 sync: an empty value never beats real metadata, whatever the dates (repairs 'Unknown author')", () => {
    const phone = new Device("phone");
    phone.live.books!.b1 = book("b1", { authors: "[]", status: "reading", updated_at: "2026-12-20T00:00:00.000Z" }); // newer row, empty authors
    stamp(phone.mirror, phone.live, phone.hlc, "phone", { migrating: true });
    expect(phone.mirror.books.b1.c.authors).toBe(ZERO);
    mergeMirror(phone.mirror, remoteMirror(v1));
    project(phone.mirror, phone.live);
    expect(phone.live.books!.b1).toMatchObject({ authors: '["Real Author"]', status: "reading" });
  });
});

// ── Fixtures for the Rust twin ───────────────────────────────────────
describe("cross-language fixtures", () => {
  it("writes __fixtures__/crdt-cases.json (merged by src-tauri/src/crdt.rs tests)", async () => {
    const cases: { name: string; local: Mirror; remote: Mirror; expected: Mirror; conflicts: number }[] = [];
    const samples = await fc.sample(scenario, { numRuns: 40, seed: 20261230 }); // fast-check 5: async
    samples.forEach((sc, i) => {
      const ds = run(sc);
      for (const d of ds) d.publish();
      const local = clone(ds[0].published), remote = clone(ds[ds.length - 1].published);
      const expected = clone(local);
      const r = mergeMirror(expected, remote);
      cases.push({ name: `random-${i}`, local, remote, expected, conflicts: r.conflicts });
    });
    // Hand-made: concurrent note bodies, same-file uids, delete vs edit.
    const [a, b] = devices(2, [0, 0]);
    a.live.notes!.n = { id: "n", title: "T", body: "base" }; b.syncWith(a); a.syncWith(b);
    a.time += 5; a.live.notes!.n.body = "A"; b.time += 9; b.live.notes!.n.body = "B";
    a.live.books!.zzz = book("zzz", { files: '[{"hash":"h-b1","format":"pdf","name":"b1.pdf","size":1}]' });
    delete b.live.annotations; b.live.annotations = {};
    a.publish(); b.publish();
    const expected = clone(a.published);
    const r = mergeMirror(expected, b.published);
    cases.push({ name: "notes-conflict-and-alias", local: a.published, remote: b.published, expected, conflicts: r.conflicts });
    expect(cases.some((c) => c.conflicts > 0)).toBe(true);
    writeFileSync(join(__dirname, "__fixtures__", "crdt-cases.json"), JSON.stringify(cases));
  });
});
