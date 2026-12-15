import { makeLineItem } from "@/lib/line";
import type { PlanItem } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Makes one product of the line in Printify: compose the art, upload it, create, price, and return the card. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const item = body.item as PlanItem | undefined;
  if (!item?.itemKey || !item.name || typeof body.image !== "string") return Response.json({ error: "Invalid product" }, { status: 400 });
  try {
    const product = await makeLineItem(item, body.image, typeof body.brandName === "string" ? body.brandName : "");
    return Response.json({ product });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
