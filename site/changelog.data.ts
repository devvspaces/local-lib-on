// Release notes for the "What's new" page, read from changelogs/changelogs.json at build time.
// That file is also what the release workflow turns into GitHub release notes.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface Release { version: string; date: string; features?: string[]; fixes?: string[] }

const file = fileURLToPath(new URL("../changelogs/changelogs.json", import.meta.url));

export default {
  watch: [file],
  load(): Release[] {
    const all = JSON.parse(readFileSync(file, "utf8")) as Release[];
    return [...all].sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
  },
};

declare const data: Release[];
export { data };
