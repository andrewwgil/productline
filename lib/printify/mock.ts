// An in-memory Printify, used when PRINTIFY_API_TOKEN is unset.
// It answers the same REST paths with the same shapes, so every flow runs end to end.
import { PrintifyError } from "./errors";
import { ITEMS, retailCents, type ItemSpec, type Shape } from "./config";
import type { CreateProductBody, PfBlueprint, PfCatalogVariant, PfProduct, PfShop, PfUpload } from "./types";

type Store = { uploads: Map<string, PfUpload & { thumb: string }>; products: Map<string, PfProduct & { shape: Shape }> };
const g = globalThis as unknown as { __printifyMock?: Store };
const store = (g.__printifyMock ??= { uploads: new Map(), products: new Map() });
const DELAY = Number(process.env.MOCK_JOB_DELAY_MS ?? 400);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const hexId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 24);

export const MOCK_SHOP: PfShop = { id: 0, title: "Productline Demo Shop", sales_channel: "custom_integration" };

/** Sizes and placeholder pixels close to Printify's for each curated item. */
const MOCK_VARIANTS: Record<Shape, { title: string; options: Record<string, string>; w: number; h: number; position?: string[]; factor: number }[]> = {
  poster: [
    { title: '12" x 18"', options: { size: '12" x 18"' }, w: 3600, h: 5400, factor: 1 },
    { title: '18" x 24"', options: { size: '18" x 24"' }, w: 5400, h: 7200, factor: 1.55 },
    { title: '24" x 36"', options: { size: '24" x 36"' }, w: 7200, h: 10800, factor: 2.2 },
  ],
  mug: [
    { title: "11oz", options: { size: "11oz", color: "White" }, w: 2475, h: 1155, factor: 1 },
    { title: "15oz", options: { size: "15oz", color: "White" }, w: 2700, h: 1200, factor: 1.25 },
  ],
  tee: ["S", "M", "L", "XL", "2XL"].map((size, i) => ({ title: `White / ${size}`, options: { color: "White", size }, w: 3951, h: 4919, factor: i === 4 ? 1.22 : 1 })),
  tote: [
    { title: '16" x 16" / Black', options: { size: '16" × 16"', color: "Black" }, w: 4800, h: 4800, position: ["front", "back"], factor: 1 },
    { title: '18" x 18" / Black', options: { size: '18" × 18"', color: "Black" }, w: 5400, h: 5400, position: ["front", "back"], factor: 1.12 },
  ],
  pillow: [
    { title: '18" x 18"', options: { size: '18" × 18"' }, w: 5400, h: 5400, position: ["front", "back"], factor: 1 },
    { title: '14" x 14"', options: { size: '14" × 14"' }, w: 4200, h: 4200, position: ["front", "back"], factor: 0.88 },
    { title: '20" x 20"', options: { size: '20" × 20"' }, w: 6000, h: 6000, position: ["front", "back"], factor: 1.18 },
  ],
  "phone-case": ["iPhone 16 Pro", "iPhone 16", "iPhone 15 Pro", "iPhone 15", "iPhone 14", "Samsung Galaxy S24"].map((model) => ({
    title: `${model} / Glossy`, options: { size: model, surface: "Glossy" }, w: 1290, h: 2550, factor: 1,
  })),
  sticker: [
    { title: '3" × 3" / White', options: { size: '3" × 3"', color: "White" }, w: 900, h: 900, factor: 1 },
    { title: '4" × 4" / White', options: { size: '4" × 4"', color: "White" }, w: 1200, h: 1200, factor: 1.15 },
    { title: '6" × 6" / White', options: { size: '6" × 6"', color: "White" }, w: 1800, h: 1800, factor: 1.45 },
  ],
};

const PROVIDERS: Record<Shape, string> = {
  poster: "Printify Choice", mug: "Printify Choice", tee: "Printify Choice", tote: "MWW On Demand",
  pillow: "MWW On Demand", "phone-case": "WOYC", sticker: "Printify Choice",
};

const BLUEPRINT_TITLES: Record<Shape, { title: string; brand: string; model: string }> = {
  poster: { title: "Matte Vertical Posters", brand: "Generic brand", model: "Matte poster" },
  mug: { title: "Mug 11oz", brand: "Generic brand", model: "Ceramic mug" },
  tee: { title: "Unisex Jersey Short Sleeve Tee", brand: "Bella+Canvas", model: "3001" },
  tote: { title: "Tote Bag (AOP)", brand: "Generic brand", model: "AOP tote" },
  pillow: { title: "Spun Polyester Square Pillow", brand: "Generic brand", model: "Square pillow" },
  "phone-case": { title: "Tough Phone Cases", brand: "Case-Mate", model: "Tough" },
  sticker: { title: "Kiss-Cut Stickers", brand: "Generic brand", model: "Kiss-cut" },
};

const variantId = (item: ItemSpec, index: number) => item.pin.blueprintId * 1000 + index + 1;
const byBlueprint = (id: number) => ITEMS.find((item) => item.pin.blueprintId === id);

function catalogVariants(item: ItemSpec): PfCatalogVariant[] {
  return MOCK_VARIANTS[item.key].map((v, i) => ({
    id: variantId(item, i),
    title: v.title,
    options: v.options,
    placeholders: (v.position ?? ["front"]).map((position) => ({ position, width: v.w, height: v.h, decoration_method: "dtg" })),
  }));
}

function variantCost(item: ItemSpec, id: number): number {
  const index = id - item.pin.blueprintId * 1000 - 1;
  const factor = MOCK_VARIANTS[item.key][index]?.factor ?? 1;
  return Math.round(item.estimateCostUsd * factor * 100);
}

function blueprint(item: ItemSpec): PfBlueprint {
  return { id: item.pin.blueprintId, ...BLUEPRINT_TITLES[item.key], description: `${item.name}, printed on demand.`, images: [`/api/blank/${item.key}`] };
}

export async function mockRequest(method: string, rawPath: string, body: unknown): Promise<unknown> {
  const path = rawPath.split("?")[0];
  const fail = (status: number, message: string): never => {
    throw new PrintifyError(status, String(status), `Printify (mock) ${method} ${path} ${status}: ${message}`);
  };
  let m: RegExpMatchArray | null;

  if (method === "GET" && path === "/shops.json") return [MOCK_SHOP];
  if (method === "GET" && path === "/catalog/blueprints.json") return ITEMS.map(blueprint);
  if (method === "GET" && (m = path.match(/^\/catalog\/blueprints\/(\d+)\.json$/))) {
    const item = byBlueprint(Number(m[1]));
    return item ? blueprint(item) : fail(404, "Blueprint not found");
  }
  if (method === "GET" && (m = path.match(/^\/catalog\/blueprints\/(\d+)\/print_providers\.json$/))) {
    const item = byBlueprint(Number(m[1]));
    return item ? [{ id: item.pin.providerId, title: PROVIDERS[item.key] }] : fail(404, "Blueprint not found");
  }
  if (method === "GET" && (m = path.match(/^\/catalog\/blueprints\/(\d+)\/print_providers\/(\d+)\/variants\.json$/))) {
    const item = byBlueprint(Number(m[1]));
    if (!item || item.pin.providerId !== Number(m[2])) return fail(404, "Provider does not fulfill this blueprint");
    return { id: item.pin.providerId, title: PROVIDERS[item.key], variants: catalogVariants(item) };
  }

  if (method === "POST" && path === "/uploads/images.json") {
    const input = body as { file_name?: string; contents?: string };
    if (!input?.file_name || !input.contents) return fail(400, "file_name and contents are required");
    const sharp = (await import("sharp")).default;
    const bytes = Buffer.from(input.contents, "base64");
    const meta = await sharp(bytes).metadata();
    // Keep transparency (apparel prints) so the drawn mockup shows the garment through it.
    const alpha = Boolean(meta.hasAlpha);
    const small = sharp(bytes).resize(720, 720, { fit: "inside" });
    const thumb = alpha ? await small.png().toBuffer() : await small.flatten({ background: "#ffffff" }).jpeg({ quality: 82 }).toBuffer();
    const dataUrl = `data:image/${alpha ? "png" : "jpeg"};base64,${thumb.toString("base64")}`;
    const upload = {
      id: hexId(), file_name: input.file_name, width: meta.width ?? 0, height: meta.height ?? 0, size: bytes.length,
      mime_type: meta.format === "png" ? "image/png" : "image/jpeg", preview_url: dataUrl,
      upload_time: new Date().toISOString(), thumb: dataUrl,
    };
    store.uploads.set(upload.id, upload);
    const { thumb: _thumb, ...out } = upload;
    void _thumb;
    return out;
  }

  if ((m = path.match(/^\/shops\/([^/]+)\/products\.json$/))) {
    if (method === "GET") return { data: [...store.products.values()].reverse(), current_page: 1, last_page: 1 };
    if (method === "POST") return createMockProduct(body as CreateProductBody, fail);
  }
  if ((m = path.match(/^\/shops\/([^/]+)\/products\/([^/]+)\.json$/))) {
    const product = store.products.get(decodeURIComponent(m[2]));
    if (!product) return fail(404, "Product not found");
    if (method === "GET") return strip(product);
    if (method === "DELETE") { store.products.delete(product.id); return {}; }
    if (method === "PUT") {
      const patch = body as Partial<CreateProductBody>;
      if (patch.title) product.title = patch.title;
      if (patch.description) product.description = patch.description;
      for (const v of patch.variants ?? []) {
        const have = product.variants.find((variant: PfProduct["variants"][number]) => variant.id === v.id);
        if (have) { have.price = v.price; have.is_enabled = v.is_enabled; }
      }
      product.updated_at = new Date().toISOString();
      return strip(product);
    }
  }
  if (method === "POST" && (m = path.match(/^\/shops\/([^/]+)\/products\/([^/]+)\/(publish|publishing_succeeded|publishing_failed|unpublish)\.json$/))) {
    const product = store.products.get(decodeURIComponent(m[2]));
    if (!product) return fail(404, "Product not found");
    if (m[3] === "publish") product.is_locked = true;
    if (m[3] === "publishing_succeeded") { product.is_locked = false; product.external = (body as { external: PfProduct["external"] }).external; }
    if (m[3] === "publishing_failed") product.is_locked = false;
    if (m[3] === "unpublish") product.external = null;
    return m[3] === "publish" || m[3] === "unpublish" ? {} : { product_id: product.id };
  }
  return fail(404, "Not in the mock");
}

function strip(product: PfProduct & { shape: Shape }): PfProduct {
  const { shape: _shape, ...rest } = product;
  void _shape;
  return rest;
}

async function createMockProduct(body: CreateProductBody, fail: (status: number, message: string) => never): Promise<PfProduct> {
  const item = byBlueprint(body.blueprint_id);
  if (!item || item.pin.providerId !== body.print_provider_id) return fail(400, "Unknown blueprint or print provider");
  if (!body.title || !body.variants?.length || !body.print_areas?.length) return fail(400, "title, variants and print_areas are required");
  const known = new Set(catalogVariants(item).map((v) => v.id));
  if (body.variants.some((v) => !known.has(v.id))) return fail(400, "A variant does not belong to this blueprint and provider");
  const imageId = body.print_areas[0]?.placeholders[0]?.images[0]?.id;
  const upload = imageId ? store.uploads.get(imageId) : undefined;
  if (!upload) return fail(400, "Upload an image before creating the product");
  await sleep(DELAY);
  const { renderMockup } = await import("./mockup");
  const scene = await renderMockup(item.key, upload.thumb, 900);
  const enabled = body.variants.filter((v) => v.is_enabled).map((v) => v.id);
  const sent = new Map(body.variants.map((v) => [v.id, v]));
  const product: PfProduct & { shape: Shape } = {
    id: hexId(),
    shape: item.key,
    title: body.title,
    description: body.description,
    tags: body.tags ?? [],
    blueprint_id: item.pin.blueprintId,
    print_provider_id: item.pin.providerId,
    shop_id: MOCK_SHOP.id,
    variants: catalogVariants(item).map((v, i) => {
      const cost = variantCost(item, v.id);
      return { id: v.id, sku: `MOCK-${v.id}`, title: v.title, cost, price: sent.get(v.id)?.price ?? retailCents(cost), is_enabled: Boolean(sent.get(v.id)?.is_enabled), is_default: i === 0, is_available: true, options: [] };
    }),
    images: [
      { src: scene, variant_ids: enabled, position: "front", is_default: true },
      { src: upload.thumb, variant_ids: enabled, position: "other", is_default: false },
    ],
    print_areas: body.print_areas,
    external: null,
    visible: true,
    is_locked: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  store.products.set(product.id, product);
  return strip(product);
}
