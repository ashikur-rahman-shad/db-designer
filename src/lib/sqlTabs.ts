import { create } from "zustand";
import { runSql } from "./simulationApi";
import type { QueryResult } from "./simulationTypes";

/**
 * The SQL panel's tabs: each has its own query text and its own last result. The texts (and the open tab) are kept per
 * design in this browser; results live as long as the page (closing the panel keeps them).
 */
export interface SqlTab {
  id: string;
  title: string;
  sql: string;
}

export interface TabRun {
  result: QueryResult | null;
  failure: string | null;
  running: boolean;
}

interface SqlTabsState {
  designId: string | null;
  tabs: SqlTab[];
  activeId: string;
  runs: Record<string, TabRun>;
  /** Load the tabs of a design (no-op when they are already loaded). */
  loadFor(designId: string): void;
  add(): void;
  close(id: string): void;
  rename(id: string, title: string): void;
  setSql(id: string, sql: string): void;
  activate(id: string): void;
  run(id: string, sql: string): Promise<void>;
  clear(id: string): void;
}

const key = (designId: string) => `dbd.sqlTabs.${designId}`;
const newId = () => Math.random().toString(36).slice(2, 10);
const IDLE: TabRun = { result: null, failure: null, running: false };

/** "Query 1", "Query 2", ...: the lowest number not in use. */
function nextTitle(tabs: SqlTab[]): string {
  for (let n = 1; ; n++) if (!tabs.some((t) => t.title === `Query ${n}`)) return `Query ${n}`;
}

function read(designId: string): { tabs: SqlTab[]; activeId: string } {
  try {
    const v = JSON.parse(localStorage.getItem(key(designId)) ?? "null");
    if (v && Array.isArray(v.tabs) && v.tabs.length) {
      const tabs = (v.tabs as SqlTab[]).filter((t) => t && typeof t.id === "string").map((t) => ({ id: t.id, title: String(t.title ?? ""), sql: String(t.sql ?? "") }));
      if (tabs.length) return { tabs, activeId: tabs.some((t) => t.id === v.activeId) ? v.activeId : tabs[0].id };
    }
    // The single query box of the first version of the panel.
    const old = localStorage.getItem(`dbd.sql.${designId}`) ?? "";
    const t = { id: newId(), title: "Query 1", sql: old };
    return { tabs: [t], activeId: t.id };
  } catch {
    const t = { id: newId(), title: "Query 1", sql: "" };
    return { tabs: [t], activeId: t.id };
  }
}

export const useSqlTabs = create<SqlTabsState>()((set, get) => {
  // Written right away (a small value): nothing is lost when the page is closed or reloaded just after a change.
  const save = () => {
    const { designId, tabs, activeId } = get();
    if (!designId) return;
    try { localStorage.setItem(key(designId), JSON.stringify({ tabs, activeId })); } catch { /* private mode etc. */ }
  };
  const patchRun = (id: string, p: Partial<TabRun>) => set((s) => ({ runs: { ...s.runs, [id]: { ...(s.runs[id] ?? IDLE), ...p } } }));
  return {
    designId: null,
    tabs: [],
    activeId: "",
    runs: {},
    loadFor: (designId) => {
      if (get().designId === designId) return;
      set({ designId, ...read(designId), runs: {} });
    },
    add: () => {
      const t = { id: newId(), title: nextTitle(get().tabs), sql: "" };
      set((s) => ({ tabs: [...s.tabs, t], activeId: t.id }));
      save();
    },
    close: (id) => {
      const { tabs, activeId } = get();
      if (tabs.length <= 1) {
        // The last tab is emptied instead of closed: there is always one.
        set({ tabs: [{ ...tabs[0], sql: "", title: "Query 1" }] });
        patchRun(tabs[0].id, IDLE);
      } else {
        const i = tabs.findIndex((t) => t.id === id);
        const rest = tabs.filter((t) => t.id !== id);
        set((s) => {
          const runs = { ...s.runs };
          delete runs[id];
          return { tabs: rest, runs, activeId: activeId === id ? rest[Math.min(i, rest.length - 1)].id : activeId };
        });
      }
      save();
    },
    rename: (id, title) => {
      set((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, title: title.trim() || t.title } : t)) }));
      save();
    },
    setSql: (id, sql) => {
      set((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, sql } : t)) }));
      save();
    },
    activate: (id) => { set({ activeId: id }); save(); },
    run: async (id, sql) => {
      if (!sql.trim() || get().runs[id]?.running) return;
      patchRun(id, { running: true, failure: null });
      try {
        patchRun(id, { result: await runSql(sql), running: false });
      } catch (e) {
        patchRun(id, { result: null, failure: (e as Error).message, running: false });
      }
    },
    clear: (id) => patchRun(id, { result: null, failure: null }),
  };
});
