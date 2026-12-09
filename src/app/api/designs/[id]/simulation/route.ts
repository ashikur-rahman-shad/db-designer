import { NextResponse } from "next/server";
import { handle } from "@/server/auth";
import { designRepository } from "@/server/designRepository";
import { requireAccess } from "@/server/guards";
import { ensureSimulation, SimulationError } from "@/server/simulation";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/**
 * Start the simulation: create the design's simulation database, or rebuild it when the saved design's schema changed
 * (`{ reset: true }` rebuilds it anyway, back to the dummy data). Unchanged schema = the database is kept as it is.
 * The simulation changes data, so it needs edit access.
 */
export async function POST(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id } = await params;
    await requireAccess("design", id, "edit");
    const design = designRepository.get(id);
    if (!design) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const body = await req.json().catch(() => ({}));
    try {
      return NextResponse.json(ensureSimulation(id, design.data, body?.reset === true));
    } catch (e) {
      const status = e instanceof SimulationError ? e.status : 500;
      return NextResponse.json({ error: (e as Error).message }, { status });
    }
  });
}
