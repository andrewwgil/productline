import { itemSpec } from "@/lib/printify/config";
import { mockupSvg } from "@/lib/printify/mockup";

/** A drawn blank of a curated item, for mock mode where there is no catalog photo. */
export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  const spec = itemSpec(key);
  if (!spec) return new Response("Not found", { status: 404 });
  return new Response(mockupSvg(spec.key, null), {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" },
  });
}
