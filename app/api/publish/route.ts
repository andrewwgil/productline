import { publish } from "@/lib/printify";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Publish a product to the Printify shop's sales channel. A custom (API) shop lists it on this site's /p/<id>. */
export async function POST(req: Request) {
  const { productId } = await req.json().catch(() => ({}));
  if (typeof productId !== "string" || !/^[\w-]{6,64}$/.test(productId)) return Response.json({ error: "productId required" }, { status: 400 });
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  try {
    return Response.json(await publish(productId, origin));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
