#!/usr/bin/env node
// Screenshots of the phone web app for the user guide (site/public/screenshots/phone/).
// Also a smoke test: it fails if a screen doesn't appear or the page throws.
//
//   bun run screenshots:phone            (builds the phone app first if dist-mobile/ is missing)
//   CHROME_PATH=/path/to/chrome bun run screenshots:phone
//
// It seeds a small public-domain library straight into the app's IndexedDB and answers Dropbox
// requests with "nothing there", so it needs no account or network.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "fflate";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import puppeteer from "puppeteer-core";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "site/public/screenshots/phone");
const PORT = 4791;
const URL = `http://localhost:${PORT}/`;
const PROD_URL = "https://devvspaces.github.io/local-lib-on/";

const BROWSERS = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const browserPath = BROWSERS.find((p) => existsSync(p));
if (!browserPath) { console.error("No Chrome/Chromium found. Set CHROME_PATH."); process.exit(1); }

// ── Sample books (public domain) ─────────────────────────────
const PRIDE = [
  "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.",
  "However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered as the rightful property of some one or other of their daughters.",
  "“My dear Mr. Bennet,” said his lady to him one day, “have you heard that Netherfield Park is let at last?”",
  "Mr. Bennet replied that he had not.",
  "“But it is,” returned she; “for Mrs. Long has just been here, and she told me all about it.”",
  "Mr. Bennet made no answer.",
  "“Do not you want to know who has taken it?” cried his wife impatiently.",
  "“You want to tell me, and I have no objection to hearing it.”",
  "This was invitation enough.",
];
const page = (title, paras) => `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title></head><body><h2>${title}</h2>${paras.map((p) => `<p>${p}</p>`).join("")}</body></html>`;
const epub = zipSync({
  mimetype: [strToU8("application/epub+zip"), { level: 0 }],
  "META-INF/container.xml": strToU8(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
  "OEBPS/content.opf": strToU8(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">pride-and-prejudice</dc:identifier><dc:title>Pride and Prejudice</dc:title><dc:creator>Jane Austen</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/><item id="c3" href="c3.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/><itemref idref="c3"/></spine></package>`),
  "OEBPS/nav.xhtml": strToU8(`<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol><li><a href="c1.xhtml">Chapter 1</a></li><li><a href="c2.xhtml">Chapter 2</a></li><li><a href="c3.xhtml">Chapter 3</a></li></ol></nav></body></html>`),
  "OEBPS/c1.xhtml": strToU8(page("Chapter 1", [...PRIDE, ...PRIDE.slice(1)])),
  "OEBPS/c2.xhtml": strToU8(page("Chapter 2", PRIDE)),
  "OEBPS/c3.xhtml": strToU8(page("Chapter 3", PRIDE)),
});

const pdfDoc = await PDFDocument.create();
const serif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
const bold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
const ORIGIN = "When on board H.M.S. Beagle, as naturalist, I was much struck with certain facts in the distribution of the inhabitants of South America, and in the geological relations of the present to the past inhabitants of that continent. These facts seemed to me to throw some light on the origin of species, that mystery of mysteries, as it has been called by one of our greatest philosophers.";
const wrap = (text, width, size, font) => text.split(" ").reduce((lines, w) => { const l = lines.at(-1); if (font.widthOfTextAtSize(`${l} ${w}`, size) > width) lines.push(w); else lines[lines.length - 1] = l ? `${l} ${w}` : w; return lines; }, [""]);
for (let i = 1; i <= 3; i++) {
  const p = pdfDoc.addPage([420, 620]);
  p.drawText(i === 1 ? "INTRODUCTION" : `CHAPTER ${i - 1}`, { x: 40, y: 560, size: 16, font: bold, color: rgb(0.15, 0.15, 0.15) });
  let y = 525;
  for (let k = 0; k < 3; k++) for (const line of [...wrap(ORIGIN, 340, 12, serif), ""]) { p.drawText(line, { x: 40, y, size: 12, font: serif }); y -= 17; }
  p.drawText(String(i), { x: 205, y: 30, size: 10, font: serif });
}
const pdf = await pdfDoc.save();

const t0 = "2026-12-01T09:00:00.000Z";
const book = (uid, title, author, year, file, extra = {}) => ({
  uid, title, authors: JSON.stringify([author]), year, files: JSON.stringify(file ? [file] : []), collections: "[]", tags: "[]",
  added_at: t0, updated_at: t0, status: "unread", item_type: "book", favorite: 0,
  description: null, doi: null, edition: null, isbn: null, language: "en", metadata_source: null, num_pages: null, place: null,
  publisher: null, rating: null, series: null, series_index: null, short_title: null, subtitle: null, ...extra,
});
const books = [
  book("b-pride", "Pride and Prejudice", "Jane Austen", 1813, { hash: "h-pride", format: "epub", name: "pride.epub", size: epub.length }, { status: "reading" }),
  book("b-origin", "On the Origin of Species", "Charles Darwin", 1859, { hash: "h-origin", format: "pdf", name: "origin.pdf", size: pdf.length }, { status: "reading" }),
  book("b-medit", "Meditations", "Marcus Aurelius", 180, { hash: "h-medit", format: "epub", name: "meditations.epub", size: 1 }, { status: "reading" }),
  book("b-scarlet", "A Study in Scarlet", "Arthur Conan Doyle", 1887, { hash: "h-scarlet", format: "epub", name: "scarlet.epub", size: 1 }),
  book("b-liberty", "On Liberty", "John Stuart Mill", 1859, { hash: "h-liberty", format: "pdf", name: "liberty.pdf", size: 1 }, { status: "finished" }),
  book("b-frank", "Frankenstein", "Mary Shelley", 1818, { hash: "h-frank", format: "epub", name: "frankenstein.epub", size: 1 }),
];
const progress = (uid, percent) => ({ book_uid: uid, locator: null, percent, settings: null, updated_at: t0 });
// Notes, a research chat and a study plan, as the desktop would sync them (book references by uid).
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const note = (id, book_uid, title, body, updated_at) => ({ id, book_uid, title, body, created_at: updated_at, updated_at });
const planDay = (n, from, to, extra = {}) => ({ date: day(n), kind: "read", book_uid: "b-origin", unit: "p", from, to, label: `Pages ${from}–${to}`, minutes: 20, ...extra });
const tables = {
  books: Object.fromEntries(books.map((b) => [b.uid, b])),
  collections: {}, annotations: {}, bookmarks: {}, cards: {}, reviews: {}, tombstones: {},
  notes: {
    n1: note("n1", "b-origin", "Natural selection, in one page", "## The argument\n\n1. **Variation**: no two individuals are alike.\n2. **Inheritance**: much of it is passed on.\n3. **Struggle**: more are born than can survive.\n\nSo the variations that help survival accumulate. See [Darwin, p. 2].", "2026-12-28T18:20:00.000Z"),
    n2: note("n2", "b-origin", "Questions for chapter 3", "- How does he handle *blending inheritance*?\n- Compare with Wallace's 1858 paper", "2026-12-27T09:10:00.000Z"),
    n3: note("n3", "b-pride", "Elizabeth and Darcy", "First impressions vs. second readings: the letter in chapter 35 turns the book.", "2026-12-26T21:00:00.000Z"),
    n4: note("n4", null, "Reading list for January", "- *The Voyage of the Beagle*\n- *Persuasion*", "2026-12-29T08:00:00.000Z"),
  },
  chats: {
    "b-origin": { book_uid: "b-origin", mode: "research", scope: "book", updated_at: t0, turns: JSON.stringify([
      { user: "What is Darwin's central argument, in two sentences?", mode: "research", sources: [], tools: [],
        answer: "Species are not fixed: individuals vary, much of that variation is inherited, and more are born than can survive [@b-origin:p.2]. Over many generations the variations that help survival accumulate, which Darwin calls **natural selection** [@b-origin:p.3]." },
      { user: "Does he say where the idea came from?", mode: "research", sources: [], tools: [],
        answer: "Yes. He credits his years on HMS *Beagle* and the distribution of species in South America [@b-origin:p.1]." },
    ]) },
  },
  plans: {
    p1: { id: "p1", title: "Darwin over the holidays", active: 1, updated_at: t0,
      settings: JSON.stringify({ books: [{ book_uid: "b-origin", title: "On the Origin of Species" }], weekdays: 127, reviewEvery: 0, startDate: day(-2) }),
      days: JSON.stringify([planDay(-2, 1, 1, { done_at: t0 }), planDay(-1, 2, 2, { done_at: t0 }), planDay(0, 3, 4, { focus: "the struggle for existence" }), planDay(1, 5, 6), planDay(2, 7, 8)]) },
  },
  progress: { "b-medit": progress("b-medit", 0.63), "b-liberty": progress("b-liberty", 1) },
};
// Look up answers, so the shot doesn't depend on Wiktionary and Wikipedia.
const LOOKUP = {
  wiktionary: { en: [{ partOfSpeech: "Noun", definitions: [{ definition: "The process by which heritable traits that increase an organism's chances of survival and reproduction are favoured." }, { definition: "A choice from among alternatives." }] }] },
  wikipedia: { type: "standard", title: "Natural selection", extract: "Natural selection is the differential survival and reproduction of individuals due to differences in phenotype. It is a key mechanism of evolution, the change in the heritable traits characteristic of a population over generations.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Natural_selection" } } },
};

// ── Serve the built app ───────────────────────────────────────
const run = (cmd, args, opts = {}) => spawn(cmd, args, { cwd: ROOT, stdio: "inherit", ...opts });
const exitOf = (p) => new Promise((res) => p.on("exit", (code) => res(code)));
if (!existsSync(join(ROOT, "dist-mobile/index.html"))) {
  console.log("Building the phone app…");
  if (await exitOf(run("bun", ["run", "build:mobile"])) !== 0) process.exit(1);
}
const server = run("bunx", ["vite", "preview", "--config", "vite.mobile.config.ts", "--port", String(PORT), "--strictPort"], { stdio: "ignore" });
const stopServer = () => { try { server.kill(); } catch { /* already gone */ } };
process.on("exit", stopServer);
for (let i = 0; ; i++) {
  try { if ((await fetch(URL)).ok) break; } catch { /* not up yet */ }
  if (i > 100) { console.error("Preview server didn't start."); process.exit(1); }
  await new Promise((r) => setTimeout(r, 200));
}

// ── Drive it ─────────────────────────────────────────────────
mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "local-lib-shots-"));
const browser = await puppeteer.launch({ executablePath: browserPath, headless: true, args: ["--no-first-run", "--hide-scrollbars"], userDataDir: profile });
const tab = await browser.newPage();
await tab.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
await tab.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
await tab.setRequestInterception(true);
tab.on("request", (r) => {
  const u = r.url();
  const cors = { "Access-Control-Allow-Origin": "*" };
  if (/wiktionary\.org\/api/.test(u)) return r.respond({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(LOOKUP.wiktionary) });
  if (/wikipedia\.org\/api/.test(u)) return r.respond({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(LOOKUP.wikipedia) });
  if (!/dropbox(api)?\.com/.test(u)) return r.continue();
  // An empty Dropbox: nothing to download or list, uploads succeed.
  const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, OPTIONS" };
  if (r.method() === "OPTIONS") return r.respond({ status: 204, headers });
  if (/files\/upload/.test(u)) return r.respond({ status: 200, headers, contentType: "application/json", body: "{}" });
  return r.respond({ status: 409, headers, contentType: "application/json", body: JSON.stringify({ error_summary: "path/not_found/" }) });
});
const errors = [];
tab.on("pageerror", (e) => errors.push(e.message));
tab.on("console", (m) => { if (m.type() === "error" && !/409|Failed to load resource/.test(m.text())) errors.push(m.text()); });

const pause = (ms = 500) => new Promise((r) => setTimeout(r, ms));
const waitText = (re, timeout = 10000) => tab.waitForFunction((s) => new RegExp(s).test(document.body.innerText), { timeout }, re.source);
const shot = async (name, { hideToasts = false } = {}) => {
  if (hideToasts) await tab.evaluate(() => { for (const b of document.querySelectorAll(".mobile-toasts button")) b.click(); });
  await pause(400); await tab.screenshot({ path: join(OUT, `${name}.png`) }); console.log(`  ✓ ${name}.png`); };
const click = async (sel) => { const el = await tab.waitForSelector(sel, { timeout: 8000 }); await el.click(); await pause(); };
const clickText = async (text, scope = "") => {
  const [el] = await tab.$$(`xpath/.${scope}//button[contains(normalize-space(), ${JSON.stringify(text)})]`);
  if (!el) throw new Error(`No button "${text}"`);
  await el.click(); await pause();
};
const openBook = async (title) => { const [row] = await tab.$$(`xpath/.//button[.//p[contains(., ${JSON.stringify(title)})]]`); if (!row) throw new Error(`No book "${title}"`); await row.click(); };
const back = async () => { await click('button[aria-label="Back to library"]'); await waitText(/Library/); };

let failed = false;
try {
  await tab.goto(URL, { waitUntil: "networkidle0" });
  await waitText(/Connect your library/);
  await tab.evaluate(async ({ tables, epub, pdf }) => {
    localStorage.setItem("local-lib-theme", "light");
    const db = await new Promise((res, rej) => { const r = indexedDB.open("local-lib-mobile", 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const put = (store, key, val) => new Promise((res, rej) => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    for (const [t, rows] of Object.entries(tables)) await put("tables", t, rows);
    await put("kv", "dropbox-tokens", { access_token: "demo", refresh_token: "demo", expires_at: Date.now() + 3600e3 });
    await put("kv", "config", { clientId: "a1b2c3d4e5f6g7h", deviceName: "iPhone" });
    await put("files", "h-pride", new Blob([new Uint8Array(epub)]));
    await put("files", "h-origin", new Blob([new Uint8Array(pdf)]));
  }, { tables, epub: [...epub], pdf: [...pdf] });
  await tab.reload({ waitUntil: "networkidle0" });
  await waitText(/Pride and Prejudice/);
  // Open the two downloaded books once, so the library lists them as recently read.
  for (const title of ["On the Origin of Species", "Pride and Prejudice"]) { await openBook(title); await pause(2500); await back(); }
  await pause(800);
  await tab.evaluate(() => window.scrollTo(0, 0));
  await shot("install");
  await click('button[aria-label="Not now"]');
  await shot("library");

  console.log("EPUB");
  await openBook("Pride and Prejudice");
  await tab.waitForFunction(() => !!document.querySelector("foliate-view"), { timeout: 10000 });
  await pause(2500);
  await shot("reader-epub");
  await click('button[aria-label="Display"]');
  await waitText(/Text size/);
  await shot("display");
  await click('button[aria-label="Close"]');
  await back();

  console.log("PDF");
  await openBook("On the Origin of Species");
  await tab.waitForFunction(() => !!document.querySelector(".textLayer span"), { timeout: 15000 });
  await pause(1500);
  await shot("reader-pdf");
  const selected = await tab.evaluate(() => {
    const span = [...document.querySelectorAll(".textLayer span")].find((s) => /mystery of mysteries|origin of species/.test(s.textContent ?? "")) ?? document.querySelectorAll(".textLayer span")[3];
    if (!span) return false;
    const r = document.createRange(); r.selectNodeContents(span);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    return true;
  });
  if (!selected) throw new Error("No text in the PDF's text layer");
  await tab.waitForSelector('button[aria-label^="Highlight · "]', { timeout: 5000 });
  await shot("selection");
  await click('button[aria-label^="Highlight · "]');
  await click('button[aria-label="Highlights and bookmarks"]');
  await pause(600);
  await shot("highlights");
  await clickText("Edit");
  await clickText("Make card");
  await clickText("Done");
  await click('button[aria-label="Notes, research and schedule"]');
  await clickText("schedule");
  await waitText(/Darwin over the holidays/);
  await shot("schedule", { hideToasts: true });
  await click('button[aria-label="Close"]');
  // Look up a phrase from the selection bar.
  await tab.evaluate(() => {
    const span = [...document.querySelectorAll(".textLayer span")].find((s) => (s.textContent ?? "").trim().length > 4);
    const r = document.createRange(); r.selectNodeContents(span);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
  });
  await click('button[aria-label="Look up"]');
  await tab.evaluate(() => { const i = document.querySelector('input[placeholder="Look up a word or topic"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "natural selection"); i.dispatchEvent(new Event("input", { bubbles: true })); i.form.requestSubmit(); });
  await waitText(/differential survival/);
  await shot("lookup");
  await click('button[aria-label="Close"]');
  await back();

  console.log("Notebook");
  await clickText("Notebook", "//nav");
  await waitText(/Natural selection, in one page/);
  await shot("notebook");
  await clickText("Natural selection, in one page");
  await waitText(/The argument/);
  await shot("note");
  await clickText("Done");
  await clickText("research");
  await clickText("On the Origin of Species");
  await waitText(/central argument/);
  await shot("research");
  await click('button[aria-label="Back to research"]');

  console.log("Review & Settings");
  await clickText("Review", "//nav");
  await waitText(/Show answer/);
  await shot("review", { hideToasts: true });
  await clickText("Settings", "//nav");
  await waitText(/redirect URI/);
  // Show the address people will actually see, not the local preview server's.
  await tab.evaluate((u) => { for (const c of document.querySelectorAll("code")) if (c.textContent?.startsWith("http://localhost")) c.textContent = u; }, PROD_URL);
  await shot("settings", { hideToasts: true });
} catch (e) {
  failed = true;
  console.error(`✗ ${e.message}`);
  await tab.screenshot({ path: join(tmpdir(), "local-lib-shots-failure.png") }).catch(() => {});
  console.error(`  Screen at failure: ${join(tmpdir(), "local-lib-shots-failure.png")}`);
}

if (errors.length) { failed = true; console.error(`Page errors:\n  ${[...new Set(errors)].join("\n  ")}`); }
await browser.close();
stopServer();
rmSync(profile, { recursive: true, force: true });
console.log(failed ? "Failed." : `Done: screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);
