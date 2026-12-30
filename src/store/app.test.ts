import { describe, expect, it } from "vitest";

// Saved UI state from before panes were per tab: one shared pane.
const mem = new Map<string, string>([["local-lib-ui", JSON.stringify({ state: { tabs: [{ key: "a", bookId: 1, title: "A" }], activeTab: "a", sidePane: { kind: "notebook", bookId: 1 } }, version: 0 })]]);
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } });
(globalThis as { window?: unknown }).window ??= globalThis;
const { useApp } = await import("./app");

describe("reader side panes", () => {
  it("drops the old shared pane when loading saved state", () => {
    expect(useApp.getState().tabs.map((t) => t.key)).toEqual(["a"]);
    expect(useApp.getState().sidePanes).toEqual({});
    expect("sidePane" in useApp.getState()).toBe(false);
  });

  it("keeps each tab's pane to itself", () => {
    const s = useApp.getState();
    s.openBook(2, "B");
    const b = useApp.getState().activeTab!;
    s.setSidePane("a", { kind: "assistant", bookId: 1 });
    expect(useApp.getState().sidePanes.a?.kind).toBe("assistant");
    expect(useApp.getState().sidePanes[b] ?? null).toBeNull(); // opening it in A doesn't open it in B
    s.setSidePane(b, { kind: "notebook", bookId: 2 });
    s.setSidePane("a", null);
    expect(useApp.getState().sidePanes.a).toBeNull(); // closing it in A doesn't close it in B
    expect(useApp.getState().sidePanes[b]?.kind).toBe("notebook");
  });

  it("forgets a tab's pane when the tab closes, and persists only open tabs' panes without pending asks", () => {
    const s = useApp.getState();
    const b = useApp.getState().tabs.find((t) => t.key !== "a")!.key;
    s.setSidePane(b, { kind: "assistant", bookId: 2, ask: { prompt: "hi", nonce: 1 } });
    expect(JSON.parse(mem.get("local-lib-ui")!).state.sidePanes[b]).toEqual({ kind: "assistant", bookId: 2 });
    s.closeTab(b);
    expect(b in useApp.getState().sidePanes).toBe(false);
  });
});
