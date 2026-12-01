/** Shapes exchanged with the simulation API (`/api/designs/:id/simulation/...`). Types only: shared by client and server. */

export type Cell = string | number | null;

export interface SimulationInfo {
  /** What happened: a new database, a rebuild (schema changed / reset), or the existing one kept. */
  state: "created" | "rebuilt" | "kept";
  /** The schema text it was built from (the client compares it with the current design's). */
  schema: string;
  builtAt: string;
  /** What could not be created / loaded exactly as designed. */
  warnings: string[];
  /** File name inside the simulation folder. */
  file: string;
}

export interface StatementResult {
  sql: string;
  /** For statements that return rows. */
  columns?: string[];
  rows?: Cell[][];
  /** More rows than were sent. */
  truncated?: boolean;
  /** For statements that change data. */
  changes?: number;
  lastInsertRowid?: number | string;
  ms: number;
}

export interface QueryResult {
  results: StatementResult[];
  /** The first statement that failed (the ones after it are not run). */
  error?: { index: number; sql: string; message: string };
}

export interface PageResult {
  columns: string[];
  rows: Cell[][];
  total: number;
  page: number;
  pageSize: number;
}
