// User guide (VitePress). Served at <pages>/docs/ next to the phone app; see .github/workflows/pages.yml.
import { defineConfig } from "vitepress";

const REPO = "https://github.com/devvspaces/local-lib-on";
const APP = "https://devvspaces.github.io/local-lib-on/";
const base = process.env.DOCS_BASE ?? "/docs/";

export default defineConfig({
  title: "Local Lib",
  titleTemplate: ":title · Local Lib guide",
  description: "User guide for Local Lib, a local-first library and reader for PDFs and ebooks, on desktop and phone.",
  lang: "en",
  base,
  outDir: "../dist-docs",
  cleanUrls: true,
  lastUpdated: true,
  head: [
    ["link", { rel: "icon", type: "image/png", href: `${base}favicon.png` }],
    ["meta", { name: "theme-color", content: "#b4532a" }],
  ],
  themeConfig: {
    logo: "/logo.png",
    nav: [
      { text: "Get started", link: "/start/install", activeMatch: "/start/" },
      { text: "Sync", link: "/sync/", activeMatch: "/sync/" },
      { text: "Features", link: "/reading/basics", activeMatch: "/(reading|study|research|discover|integrations)/" },
      { text: "Help", link: "/help/troubleshooting", activeMatch: "/help/" },
      { text: "What's new", link: "/changelog" },
      { text: "Open phone app", link: APP },
      { text: "Download", link: `${REPO}/releases/latest` },
    ],
    sidebar: [
      { text: "Get started", items: [
        { text: "Install the desktop app", link: "/start/install" },
        { text: "Your first library", link: "/start/first-library" },
        { text: "Get it on your phone", link: "/start/phone" },
        { text: "Updating", link: "/start/updating" },
      ] },
      { text: "Sync & backup", items: [
        { text: "How sync works", link: "/sync/" },
        { text: "Dropbox", link: "/sync/dropbox" },
        { text: "OneDrive", link: "/sync/onedrive" },
        { text: "Google Drive", link: "/sync/google-drive" },
        { text: "Cloud folder & WebDAV", link: "/sync/folder-and-webdav" },
        { text: "End-to-end encryption", link: "/sync/encryption" },
        { text: "Backups & restore", link: "/sync/backups" },
      ] },
      { text: "Reading", items: [
        { text: "Reader basics", link: "/reading/basics" },
        { text: "Highlights & annotations", link: "/reading/annotations" },
        { text: "PDF tools", link: "/reading/pdf-tools" },
        { text: "Read aloud & audiobooks", link: "/reading/read-aloud" },
        { text: "Scanned books (OCR)", link: "/reading/ocr" },
      ] },
      { text: "Study", items: [
        { text: "Notebook & export", link: "/study/notebook" },
        { text: "Flashcards", link: "/study/flashcards" },
        { text: "Goals & study plans", link: "/study/study-plans" },
        { text: "Search your library", link: "/study/search" },
      ] },
      { text: "Research", items: [
        { text: "Citations & bibliographies", link: "/research/citations" },
        { text: "Cite while you write", link: "/research/cite-while-you-write" },
        { text: "Browser extension", link: "/research/browser-extension" },
        { text: "AI assistant", link: "/research/ai-assistant" },
      ] },
      { text: "Find books", items: [{ text: "Sources & downloads", link: "/discover/sources-and-downloads" }] },
      { text: "Phone app", items: [{ text: "Using the phone app", link: "/phone/using" }] },
      { text: "Integrations", items: [
        { text: "KOReader", link: "/integrations/koreader" },
        { text: "Readwise", link: "/integrations/readwise" },
      ] },
      { text: "Help", items: [
        { text: "Troubleshooting", link: "/help/troubleshooting" },
        { text: "FAQ", link: "/help/faq" },
        { text: "Privacy & your data", link: "/help/privacy" },
        { text: "Keyboard shortcuts", link: "/help/shortcuts" },
        { text: "What's new", link: "/changelog" },
      ] },
    ],
    search: { provider: "local" },
    socialLinks: [{ icon: "github", link: REPO }],
    editLink: { pattern: `${REPO}/edit/master/site/:path`, text: "Suggest a change to this page" },
    outline: { level: [2, 3] },
    footer: { message: "Local Lib is free software under the GPL-3.0-or-later.", copyright: "Your books stay yours." },
  },
});
