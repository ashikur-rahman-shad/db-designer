import { useEffect, useMemo, useState } from "react";
import { useEditor } from "@/store/editorStore";
import { saveNow } from "./designApi";
import type { PageResult, QueryResult, SimulationInfo } from "./simulationTypes";
import { sqliteSchemaText } from "./sql/sqlite";

const json = { "Content-Type": "application/json" };
const base = () => `/api/designs/${useEditor.getState().id}/simulation`;

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status}).`);
  return body as T;
}

/**
 * Starts the simulation: saves the design, then creates / rebuilds / keeps its simulation database (the server decides
 * from the schema; `reset` rebuilds it anyway). The panel is left as it is (shown or hidden). Returns false (and says why) when it failed.
 */
export async function startSimulation(reset = false): Promise<boolean> {
  const st = useEditor.getState();
  if (st.viewing) return false;
  const wasOn = st.simulation.status === "on";
  st.setSimulation({ status: "starting" });
  try {
    if (!(await saveNow())) throw new Error("The latest changes could not be saved.");
    const info = await call<SimulationInfo>(base(), { method: "POST", headers: json, body: JSON.stringify({ reset }) });
    const s = useEditor.getState();
    s.setSimulation({ status: "on", info });
    s.bumpSimulationData();
    return true;
  } catch (e) {
    useEditor.getState().setSimulation({ status: wasOn ? "on" : "off" });
    alert(`Could not start the simulation: ${(e as Error).message}`);
    return false;
  }
}

export function stopSimulation(): void {
  useEditor.getState().setSimulation({ status: "off" });
}

export async function runSql(sql: string): Promise<QueryResult> {
  const r = await call<QueryResult>(`${base()}/query`, { method: "POST", headers: json, body: JSON.stringify({ sql }) });
  // Any statement may have changed data: open data views reload.
  if (r.results.some((x) => x.changes !== undefined) || r.error) useEditor.getState().bumpSimulationData();
  return r;
}

export function fetchRows(table: string, page: number, size: number): Promise<PageResult> {
  return call<PageResult>(`${base()}/rows?${new URLSearchParams({ table, page: String(page), size: String(size) })}`);
}

export async function insertSimRow(table: string, values: Record<string, string | null>): Promise<{ rowid: number | string }> {
  const r = await call<{ rowid: number | string }>(`${base()}/rows`, { method: "POST", headers: json, body: JSON.stringify({ table, values }) });
  useEditor.getState().bumpSimulationData();
  return r;
}

/** True while the simulation is on but the design's schema differs from the one its database was built from. */
export function useSimulationOutdated(): boolean {
  const data = useEditor((s) => s.data);
  const built = useEditor((s) => (s.simulation.status === "on" ? s.simulation.info?.schema ?? null : null));
  const schema = useMemo(() => (built === null ? null : sqliteSchemaText(data)), [data, built]);
  return built !== null && schema !== built;
}

/**
 * One page of a simulation table, reloaded whenever the simulation data changes (`dataRev`) or `reload()` is called.
 * Another table starts on its first page; a page past the end is clamped by the server.
 */
export function useSimPage(table: string | undefined, size: number) {
  const dataRev = useEditor((s) => s.simulation.dataRev);
  const ready = useEditor((s) => s.simulation.status === "on");
  const [page, setPage] = useState(0);
  const [res, setRes] = useState<PageResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [shownFor, setShownFor] = useState(table);
  if (table !== shownFor) { setShownFor(table); setPage(0); setRes(null); setError(null); }

  useEffect(() => {
    if (!table || !ready) return;
    let live = true;
    setLoading(true);
    fetchRows(table, page, size)
      .then((r) => {
        if (!live) return;
        setRes(r);
        setError(null);
        if (r.page !== page) setPage(r.page);
      })
      .catch((e) => { if (live) { setRes(null); setError((e as Error).message); } })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [table, page, size, dataRev, nonce, ready]);

  return { res, error, loading, page, setPage, reload: () => setNonce((n) => n + 1) };
}
