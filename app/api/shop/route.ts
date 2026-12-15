import { shopInfo, shopItems } from "@/lib/printify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The Printify shop, whether it can publish, and the curated items with their prices. No secrets. */
export async function GET() {
  const shop = await shopInfo();
  const items = await shopItems().catch(() => []);
  return Response.json({
    shop,
    items: items.map((item) => ({
      key: item.key, name: item.name, blueprint: item.blueprintTitle, blueprintId: item.blueprintId,
      provider: item.providerName, providerId: item.providerId, variants: item.variants.map((v) => v.title),
      cost: item.cost, costSource: item.costSource, price: item.price,
    })),
  });
}
