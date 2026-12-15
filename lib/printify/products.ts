import { retailCents, type Layout } from "./config";
import { itemForBlueprint, rememberCost, shopItem } from "./catalog";
import {
  PrintifyError,
  createProduct,
  currentShop,
  getProduct,
  isPrintifyMock,
  publishProduct,
  publishingFailed,
  publishingSucceeded,
  shopId,
  updateProduct,
  uploadImage,
} from "./client";
import { composeDesign, type Design } from "./design";
import { MOCK_SHOP } from "./mock";
import type { CreateProductBody, PfPrintArea, PfProduct, ShopItem } from "./types";
import type { ProductCard } from "@/lib/types";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Where a signed-in seller edits the product in Printify. */
export const printifyEditorUrl = (productId: string) => `https://printify.com/app/editor/${encodeURIComponent(productId)}`;

/** The positions to print. All-over items get the art on every side; everything else, the front. */
function positionsFor(item: ShopItem) {
  const all = [...new Set(item.variants.flatMap((v) => v.placeholders.map((p) => p.position)))];
  if (item.surface === "allover") return all.filter((p) => !/neck|label|sleeve/i.test(p));
  return all.includes("front") ? ["front"] : all.slice(0, 1);
}

/** The placeholder the design is drawn for: the first variant's front. */
export function primaryPlaceholder(item: ShopItem) {
  const first = item.variants[0]?.placeholders ?? [];
  return first.find((p) => p.position === "front") ?? first[0] ?? { position: "front", width: 3000, height: 3000 };
}

/** One print area per placeholder size. Scale 1 fills the width; covers or contains by surface. */
export function printAreas(item: ShopItem, imageId: string, design: { width: number; height: number }): PfPrintArea[] {
  const positions = positionsFor(item);
  const groups = new Map<string, { variantIds: number[]; sizes: Record<string, { width: number; height: number }> }>();
  for (const variant of item.variants) {
    const sizes: Record<string, { width: number; height: number }> = {};
    for (const p of variant.placeholders) if (positions.includes(p.position)) sizes[p.position] = { width: p.width, height: p.height };
    const key = JSON.stringify(sizes);
    const group = groups.get(key) ?? { variantIds: [], sizes };
    group.variantIds.push(variant.id);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    variant_ids: group.variantIds,
    placeholders: Object.entries(group.sizes).map(([position, size]) => {
      const fit = (size.height * design.width) / (size.width * design.height);
      const scale = item.surface === "apparel" ? Math.min(1, fit) : Math.max(1, fit);
      return { position, images: [{ id: imageId, x: 0.5, y: 0.5, scale: Math.round(scale * 1000) / 1000, angle: 0 }] };
    }),
  }));
}

export interface MakeInput {
  itemKey: string;
  title: string;
  description: string;
  tags?: string[];
  /** The artist's image. Composed into a print file for the item. */
  source?: Buffer;
  /** A finished print file (the prize wheel draws its own). Used as-is. */
  design?: Design;
  layout?: Layout;
  background?: string;
}

/** Compose (or take) the art, upload it, create the product, price it from real costs, and read its mockups. */
export async function makeProduct(input: MakeInput): Promise<ProductCard> {
  const uploaded = await uploadDesign(input);
  const product = await createFromUpload({ ...input, ...uploaded });
  return toCard(await withMockups(product), await shopItem(input.itemKey));
}

/** Step 1: compose the art for the item's print area (or take a finished file) and upload it to Printify. */
export async function uploadDesign(input: Pick<MakeInput, "itemKey" | "source" | "design" | "layout" | "background" | "title">) {
  const item = await shopItem(input.itemKey);
  const holder = primaryPlaceholder(item);
  const layout = input.layout && item.layouts.includes(input.layout) ? input.layout : item.defaultLayout;
  const design = input.design ?? (input.source
    ? await composeDesign({ source: input.source, width: holder.width, height: holder.height, layout, surface: item.surface, background: input.background, name: input.title })
    : null);
  if (!design) throw new Error("No artwork to print.");
  const upload = await uploadImage(design.fileName, design.bytes);
  return { uploadId: upload.id, width: design.width, height: design.height, previewUrl: upload.preview_url || null };
}

/** Step 2: create the product around an uploaded image, then reprice every variant from its real cost. */
export async function createFromUpload(input: Pick<MakeInput, "itemKey" | "title" | "description" | "tags"> & { uploadId: string; width: number; height: number }): Promise<PfProduct> {
  const item = await shopItem(input.itemKey);
  const estimate = retailCents(item.cost * 100);
  const body: CreateProductBody = {
    title: input.title.slice(0, 120),
    description: input.description,
    blueprint_id: item.blueprintId,
    print_provider_id: item.providerId,
    variants: item.variants.map((v) => ({ id: v.id, price: estimate, is_enabled: true })),
    print_areas: printAreas(item, input.uploadId, input),
    ...(input.tags?.length ? { tags: input.tags.slice(0, 13) } : {}),
  };
  return reprice(await createProduct(body));
}

/** Step 3: the product with its mockups, or null while Printify has not attached image URLs yet. */
export async function readyCard(productId: string): Promise<ProductCard | null> {
  const product = await getProduct(productId);
  if (!product.images?.some((img) => img.src)) return null;
  return toCard(product, await itemForBlueprint(product.blueprint_id, product.print_provider_id));
}

/** Set every enabled variant to cost + markup, using the cost Printify reports for it. */
export async function reprice(product: PfProduct): Promise<PfProduct> {
  const enabled = product.variants.filter((v) => v.is_enabled);
  const costs = enabled.map((v) => v.cost).filter((cost) => cost > 0);
  if (!costs.length) return product;
  const item = await itemForBlueprint(product.blueprint_id, product.print_provider_id);
  if (item) rememberCost(item.key, Math.min(...costs));
  const off = enabled.some((v) => v.cost > 0 && v.price !== retailCents(v.cost));
  if (!off) return product;
  return updateProduct(product.id, {
    variants: product.variants.map((v) => ({ id: v.id, price: v.cost > 0 ? retailCents(v.cost) : v.price, is_enabled: v.is_enabled })),
  });
}

/** Create and update responses may omit image src. GET always carries it; give mockups a few seconds. */
async function withMockups(product: PfProduct): Promise<PfProduct> {
  let current = product;
  for (let attempt = 0; attempt < 4 && !current.images?.some((img) => img.src); attempt++) {
    await wait(attempt === 0 ? 600 : 1500);
    current = await getProduct(product.id);
  }
  return current;
}

const stripHtml = (html: string) => html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();

export function toCard(product: PfProduct, item?: ShopItem): ProductCard {
  const enabled = product.variants.filter((v) => v.is_enabled);
  const enabledIds = new Set(enabled.map((v) => v.id));
  const images = [...(product.images ?? [])]
    .filter((img) => img.src && (!img.variant_ids?.length || img.variant_ids.some((id) => enabledIds.has(id))))
    .sort((a, b) => Number(b.is_default) - Number(a.is_default));
  const srcs = [...new Set(images.map((img) => img.src))].slice(0, 8);
  const prices = enabled.map((v) => v.price).filter((p) => p > 0);
  const costs = enabled.map((v) => v.cost).filter((c) => c > 0);
  const design = product.print_areas?.[0]?.placeholders?.[0]?.images?.[0] as { src?: string } | undefined;
  const handle = product.external?.handle || null;
  const sizes = enabled.map((v) => v.title).filter(Boolean);
  const specs = [
    item && { label: "Product", value: item.blueprintTitle },
    item && item.brand && !/generic/i.test(item.brand) && { label: "Blank", value: [item.brand, item.model].filter(Boolean).join(" ") },
    item && { label: "Printed by", value: item.providerName },
    sizes.length && { label: sizes.length > 1 ? "Options" : "Option", value: sizes.join(", ") },
  ].filter(Boolean) as { label: string; value: string }[];
  return {
    productId: product.id,
    title: product.title,
    imageUrl: srcs[0] ?? "",
    images: srcs,
    price: prices.length ? { amount: Math.min(...prices) / 100, currency: "USD" } : null,
    cost: costs.length ? { amount: Math.min(...costs) / 100, currency: "USD" } : null,
    maker: item?.providerName ?? null,
    itemKey: item?.key ?? null,
    itemName: item?.name ?? null,
    patternImageUrl: design?.src || null,
    intro: stripHtml(product.description ?? ""),
    specs,
    productUrl: `/p/${encodeURIComponent(product.id)}`,
    printifyUrl: isPrintifyMock() ? null : printifyEditorUrl(product.id),
    storeUrl: handle,
    publishing: Boolean(product.is_locked && !handle),
    mock: isPrintifyMock(),
  };
}

export async function productCard(productId: string): Promise<ProductCard> {
  const product = await getProduct(productId);
  return toCard(product, await itemForBlueprint(product.blueprint_id, product.print_provider_id));
}

export interface ShopInfo { title: string; salesChannel: string; channelLabel: string; canPublish: boolean; custom: boolean; mock: boolean; ready: boolean; problem: string | null }

const CHANNELS: Record<string, string> = {
  shopify: "Shopify", etsy: "Etsy", woocommerce: "WooCommerce", ebay: "eBay", tiktok: "TikTok Shop", squarespace: "Squarespace",
  wix: "Wix", bigcommerce: "BigCommerce", prestashop: "PrestaShop", custom_integration: "this site", disconnected: "no sales channel",
};

let shopCache: { at: number; info: ShopInfo } | null = null;

/** The shop behind PRINTIFY_SHOP_ID and what publishing can do there. */
export async function shopInfo(): Promise<ShopInfo> {
  if (shopCache && Date.now() - shopCache.at < 5 * 60_000 && shopCache.info.mock === isPrintifyMock()) return shopCache.info;
  let info: ShopInfo;
  if (isPrintifyMock()) {
    info = { title: MOCK_SHOP.title, salesChannel: MOCK_SHOP.sales_channel, channelLabel: "this site", canPublish: true, custom: true, mock: true, ready: true, problem: null };
  } else if (!shopId()) {
    info = { title: "", salesChannel: "", channelLabel: "", canPublish: false, custom: false, mock: false, ready: false, problem: "PRINTIFY_SHOP_ID is not set." };
  } else {
    try {
      const shop = await currentShop();
      if (!shop) {
        info = { title: "", salesChannel: "", channelLabel: "", canPublish: false, custom: false, mock: false, ready: false, problem: "This token cannot see PRINTIFY_SHOP_ID. GET /v1/shops.json lists the shops it can use." };
      } else {
        const channel = shop.sales_channel || "disconnected";
        info = {
          title: shop.title,
          salesChannel: channel,
          channelLabel: CHANNELS[channel] ?? channel.replace(/_/g, " "),
          canPublish: channel !== "disconnected",
          custom: channel === "custom_integration",
          mock: false,
          ready: true,
          problem: channel === "disconnected" ? "The Printify shop has no sales channel, so products can be made but not published." : null,
        };
      }
    } catch (err) {
      info = { title: "", salesChannel: "", channelLabel: "", canPublish: false, custom: false, mock: false, ready: false, problem: err instanceof Error ? err.message : String(err) };
    }
  }
  shopCache = { at: Date.now(), info };
  return info;
}

/**
 * Publish to the shop's sales channel.
 * Shopify, Etsy and the rest list it themselves and report back a handle.
 * A custom (API) shop has no storefront of its own, so this site is the storefront:
 * its /p/<id> page is reported as the handle with publishing_succeeded.
 */
export async function publish(productId: string, origin: string): Promise<{ status: "published" | "publishing"; url: string | null; channel: string }> {
  const shop = await shopInfo();
  if (!shop.canPublish) throw new PrintifyError(400, "NO_CHANNEL", shop.problem || "Connect a sales channel to this Printify shop to publish.");
  await publishProduct(productId);
  if (!shop.custom) return { status: "publishing", url: null, channel: shop.channelLabel };
  const url = `${origin.replace(/\/$/, "")}/p/${encodeURIComponent(productId)}`;
  try {
    await publishingSucceeded(productId, { id: productId, handle: url });
  } catch (err) {
    await publishingFailed(productId, "Productline could not confirm the listing.").catch(() => undefined);
    throw err;
  }
  return { status: "published", url, channel: shop.channelLabel };
}
