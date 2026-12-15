import { shopItems } from "@/lib/printify";
import { authorize, json, options } from "@/lib/share/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return options(req);
}

/** The curated Printify items a share can become. The token stays on the server. */
export async function GET(req: Request) {
  const denied = authorize(req);
  if (denied) return denied;
  try {
    const items = await shopItems();
    return json(req, {
      categories: items.map((item) => ({ categoryId: item.key, name: item.name, imageUrl: item.previewUrl, price: item.price })),
    });
  } catch (err) {
    return json(req, { error: err instanceof Error ? err.message : "Could not load the catalog." }, 502);
  }
}
