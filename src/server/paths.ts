import path from "node:path";

/** The design database file (`DB_PATH`, default `data/designs.db`). Other data files (simulations) live next to it. */
export function designDbPath(): string {
  return process.env.DB_PATH ?? path.join(process.cwd(), "data", "designs.db");
}
