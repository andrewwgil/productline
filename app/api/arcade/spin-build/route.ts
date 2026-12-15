import { loadCatalog, startSpin, tickSpin, type SpinStart, type SpinTick } from "@/lib/prize/server";
import { tierById } from "@/lib/prize/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Catalog for the prize wheel. The Printify token stays on the server. */
export async function GET() {
  try {
    return Response.json(await loadCatalog());
  } catch (err) {
    return Response.json({ error: message(err) }, { status: 502 });
  }
}

/**
 * action "start" draws the pattern for the spun item and uploads it to Printify.
 * action "tick" creates the product, then waits for its mockups.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return Response.json({ error: "Invalid request" }, { status: 400 });
  const action = (body as { action?: string }).action;
  try {
    if (action === "start") return Response.json(await startSpin(readStart(body as Record<string, unknown>)));
    if (action === "tick") return Response.json(await tickSpin(readTick(body as Record<string, unknown>)));
    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return Response.json({ error: message(err) }, { status: 502 });
  }
}

function readStart(body: Record<string, unknown>): SpinStart {
  const tier = typeof body.tier === "string" ? body.tier : "";
  if (!tierById(tier)) throw new Error("Pick Under $20 or Under $50.");
  const categoryId = stringField(body.categoryId, "categoryId");
  const paletteId = stringField(body.paletteId, "paletteId");
  const modelId = typeof body.modelId === "string" && body.modelId ? body.modelId.slice(0, 128) : undefined;
  return { tier: tier as SpinStart["tier"], categoryId, paletteId, modelId };
}

function readTick(body: Record<string, unknown>): SpinTick {
  const str = (value: unknown, max = 160) => (typeof value === "string" && value ? value.slice(0, max) : undefined);
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined);
  return {
    spinId: stringField(body.spinId, "spinId"),
    phase: body.phase === "pattern" ? "pattern" : "product",
    jobId: str(body.jobId, 64),
    categoryId: str(body.categoryId, 64),
    categoryName: str(body.categoryName, 120),
    styleName: str(body.styleName, 120),
    paletteName: str(body.paletteName, 120),
    colors: Array.isArray(body.colors) ? body.colors.filter((color): color is string => typeof color === "string").slice(0, 8) : undefined,
    patternId: str(body.patternId, 64),
    width: num(body.width),
    height: num(body.height),
  };
}

function stringField(value: unknown, name: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 160) throw new Error(`Missing ${name}.`);
  return value.trim();
}

function message(err: unknown) {
  return err instanceof Error ? err.message : "Printify could not build this prize.";
}
