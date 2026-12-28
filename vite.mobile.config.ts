// Phone web app (PWA): the readers and sync, without the Tauri backend. See docs/mobile.md.
//   bun run dev:mobile    · bun run build:mobile (→ dist-mobile/)
// Set MOBILE_BASE to the path it's served from (GitHub Pages: "/<repo>/").
import path from "path";
import { rmSync } from "fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const src = (p: string) => path.resolve(__dirname, "src", p);
const base = process.env.MOBILE_BASE ?? "/";
const outDir = path.resolve(__dirname, "dist-mobile");

// Same as vite.config.ts: PDFs go through our pdf.js engine, not foliate's adapter.
const stubFoliatePdf = (): Plugin => ({
  name: "stub-foliate-pdf",
  enforce: "pre",
  resolveId(source, importer) {
    if (source === "./pdf.js" && importer?.includes("foliate-js")) return "\0foliate-pdf-stub";
  },
  load(id) {
    if (id === "\0foliate-pdf-stub") return "export const makePDF = () => { throw new Error('PDF is handled by the pdf.js engine'); };";
  },
});

// OCR (tesseract) and DjVu are desktop-only: don't ship their 16 MB of assets.
const dropDesktopAssets = (): Plugin => ({
  name: "drop-desktop-assets",
  apply: "build",
  closeBundle() { for (const d of ["tesseract", "djvu"]) rmSync(path.join(outDir, d), { recursive: true, force: true }); },
});

export default defineConfig({
  root: path.resolve(__dirname, "mobile"),
  publicDir: path.resolve(__dirname, "public"),
  base,
  plugins: [
    stubFoliatePdf(),
    tailwindcss(),
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: ["favicon.png", "logo.png"],
      manifest: {
        name: "Local Lib",
        short_name: "Local Lib",
        description: "Your Local Lib library on the go: read, highlight and review, synced through Dropbox.",
        display: "standalone",
        orientation: "any",
        background_color: "#f7f6f3",
        theme_color: "#b4532a",
        start_url: base,
        scope: base,
        icons: [
          { src: "favicon.png", sizes: "256x256", type: "image/png" },
          { src: "logo.png", sizes: "512x512", type: "image/png" },
          { src: "logo.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,mjs,css,html,png,svg,woff2,wasm,bcmap,pfb,ttf}"],
        globIgnores: ["**/tesseract/**", "**/djvu/**", "docs/**"],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: "index.html",
        // The user guide is served from <base>docs/ by the same Pages deploy: let it load as itself.
        navigateFallbackDenylist: [/\/docs(\/|$)/],
      },
    }),
    dropDesktopAssets(),
  ],
  resolve: {
    alias: [
      { find: /^@\/lib\/api$/, replacement: src("mobile/webApi.ts") },
      { find: /^@\/lib\/ocr$/, replacement: src("mobile/shims/ocr.ts") },
      { find: /^@\/views\/review\/OcclusionEditor$/, replacement: src("mobile/shims/occlusion.ts") },
      { find: /^@tauri-apps\/api\/core$/, replacement: src("mobile/shims/tauri-core.ts") },
      { find: /^@tauri-apps\/plugin-opener$/, replacement: src("mobile/shims/tauri-opener.ts") },
      { find: "@", replacement: path.resolve(__dirname, "src") },
    ],
  },
  optimizeDeps: { exclude: ["foliate-js"] },
  build: { outDir, emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 3000 },
  server: { port: 1430, strictPort: true, host: true },
});
