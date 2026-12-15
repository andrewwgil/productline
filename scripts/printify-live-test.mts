// One real round trip against the Printify API, using the app's own config, variant picker and design composer.
//
//   node --experimental-strip-types scripts/printify-live-test.mts            # resolve catalog, make one poster, delete it
//   node --experimental-strip-types scripts/printify-live-test.mts --item mug  # any key from lib/printify/config.ts
//   node --experimental-strip-types scripts/printify-live-test.mts --keep      # leave the test product in the shop
//   node --experimental-strip-types scripts/printify-live-test.mts --catalog   # only resolve and price-check the catalog
//
// Reads PRINTIFY_API_TOKEN and PRINTIFY_SHOP_ID from the environment or .env.local. Never prints the token.
// Writes a summary (no secrets) to .printify-test/last-run.json, which is git-ignored.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { ITEMS, retailCents, type ItemSpec } from "../lib/printify/config.ts";
import { composeDesign } from "../lib/printify/design.ts";
import { patternSvg } from "../lib/printify/patterns.ts";
import { pickVariants } from "../lib/printify/variants.ts";

const BASE = "https://api.printify.com/v1";
const UA = "Productline/1.0 (+printify) live-test";
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string, fallback: string) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };

function loadEnv() {
  if (!existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv();
const token = process.env.PRINTIFY_API_TOKEN?.trim() ?? "";
let shopId = process.env.PRINTIFY_SHOP_ID?.trim() ?? "";
if (!token) {
  console.error("PRINTIFY_API_TOKEN is empty. Add it to .env.local (Printify > Profile > Connections), then run this again.");
  process.exit(2);
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "User-Agent": UA, Accept: "application/json", ...(body ? { "Content-Type": "application/json;charset=utf-8" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (res.ok) return (text ? JSON.parse(text) : {}) as T;
    if ((res.status === 429 || res.status >= 500) && attempt < 3) { await sleep(1500 * attempt); continue; }
    throw new HttpError(res.status, `${method} ${path.split("?")[0]} → ${res.status} ${text.slice(0, 400)}`);
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

type Variant = { id: number; title: string; options: Record<string, string>; placeholders: { position: string; width: number; height: number }[] };
type Product = { id: string; title: string; variants: { id: number; title: string; cost: number; price: number; is_enabled: boolean }[]; images: { src: string; is_default: boolean; position: string }[]; external?: unknown };

async function resolve(spec: ItemSpec, blueprints: () => Promise<{ id: number; title: string }[]>) {
  let bp: { id: number; title: string } | null = null;
  try {
    const pinned = await api<{ id: number; title: string }>("GET", `/catalog/blueprints/${spec.pin.blueprintId}.json`);
    if (spec.titles.some((re) => re.test(pinned.title))) bp = pinned;
  } catch (err) { if (!(err instanceof HttpError) || err.status !== 404) throw err; }
  const pinOk = Boolean(bp);
  if (!bp) for (const re of spec.titles) { bp = (await blueprints()).find((b) => re.test(b.title)) ?? null; if (bp) break; }
  if (!bp) return null;
  const providers = await api<{ id: number; title: string }[]>("GET", `/catalog/blueprints/${bp.id}/print_providers.json`);
  const ordered = [
    ...(pinOk ? providers.filter((p) => p.id === spec.pin.providerId) : []),
    ...spec.providers.flatMap((re) => providers.filter((p) => re.test(p.title))),
    ...providers,
  ].filter((p, i, list) => list.findIndex((q) => q.id === p.id) === i);
  for (const provider of ordered.slice(0, 3)) {
    const { variants } = await api<{ variants: Variant[] }>("GET", `/catalog/blueprints/${bp.id}/print_providers/${provider.id}/variants.json`);
    const chosen = pickVariants(spec, variants as never) as unknown as Variant[];
    if (chosen.length) return { key: spec.key, blueprintId: bp.id, blueprintTitle: bp.title, pinOk, providerId: provider.id, providerName: provider.title, variants: chosen };
  }
  return null;
}

const summary: Record<string, unknown> = { at: new Date().toISOString() };
try {
  const shops = await api<{ id: number; title: string; sales_channel: string }[]>("GET", "/shops.json");
  summary.shops = shops.map((s) => ({ id: s.id, title: s.title, sales_channel: s.sales_channel }));
  console.log(`Shops this token can use: ${shops.map((s) => `${s.id} "${s.title}" (${s.sales_channel})`).join(", ") || "none"}`);
  if (!shopId && shops.length === 1) { shopId = String(shops[0].id); console.log(`PRINTIFY_SHOP_ID is empty; using the only shop, ${shopId}.`); }
  const shop = shops.find((s) => String(s.id) === shopId);
  if (!shop) throw new Error(`PRINTIFY_SHOP_ID ${shopId ? `(${shopId}) is not one of these shops` : "is empty"}. Set it to one of the ids above.`);
  console.log(`Using shop "${shop.title}", sales channel: ${shop.sales_channel}`);

  console.log("\nResolving the curated catalog:");
  let all: Promise<{ id: number; title: string }[]> | null = null;
  const blueprints = () => (all ??= api("GET", "/catalog/blueprints.json"));
  const resolved = [];
  for (const spec of ITEMS) {
    const item = await resolve(spec, blueprints).catch((err) => { console.log(`  ${spec.key}: failed, ${err.message}`); return null; });
    if (!item) { console.log(`  ${spec.key}: no matching blueprint`); continue; }
    resolved.push(item);
    console.log(`  ${spec.key.padEnd(10)} blueprint ${item.blueprintId} "${item.blueprintTitle}"${item.pinOk ? "" : " (pin missed, found by title)"} · provider ${item.providerId} ${item.providerName} · ${item.variants.map((v) => v.title).join(", ")}`);
  }
  summary.catalog = resolved.map(({ variants, ...rest }) => ({ ...rest, variants: variants.map((v) => ({ id: v.id, title: v.title, placeholders: v.placeholders })) }));
  if (flag("catalog")) { finish(); process.exit(0); }

  const key = option("item", "poster");
  const spec = ITEMS.find((it) => it.key === key);
  const item = resolved.find((it) => it.key === key);
  if (!spec || !item) throw new Error(`No resolved item "${key}".`);

  const holder = item.variants[0].placeholders.find((p) => p.position === "front") ?? item.variants[0].placeholders[0];
  const art = await sharp(Buffer.from(patternSvg("bauhaus", ["#14120f", "#f4efe6", "#c8553d", "#2d5d7b", "#e8b33a"], 1600, 1600, "live-test"))).png().toBuffer();
  const design = await composeDesign({ source: art, width: holder.width, height: holder.height, layout: spec.defaultLayout, surface: spec.surface, background: "#f4efe6", name: "productline-live-test" });
  console.log(`\nDesign: ${design.width}×${design.height} ${design.mime}, ${(design.bytes.length / 1e6).toFixed(2)} MB`);

  const upload = await api<{ id: string; preview_url: string; width: number; height: number }>("POST", "/uploads/images.json", { file_name: design.fileName, contents: design.bytes.toString("base64") });
  console.log(`Uploaded image ${upload.id} (${upload.width}×${upload.height})`);

  const estimate = retailCents(spec.estimateCostUsd * 100);
  const positions = spec.surface === "allover" ? [...new Set(item.variants.flatMap((v) => v.placeholders.map((p) => p.position)))].filter((p) => !/neck|label|sleeve/i.test(p)) : [holder.position];
  const groups = new Map<string, { ids: number[]; sizes: Record<string, { width: number; height: number }> }>();
  for (const v of item.variants) {
    const sizes: Record<string, { width: number; height: number }> = {};
    for (const p of v.placeholders) if (positions.includes(p.position)) sizes[p.position] = { width: p.width, height: p.height };
    const k = JSON.stringify(sizes);
    const g = groups.get(k) ?? { ids: [], sizes };
    g.ids.push(v.id);
    groups.set(k, g);
  }
  const print_areas = [...groups.values()].map((g) => ({
    variant_ids: g.ids,
    placeholders: Object.entries(g.sizes).map(([position, size]) => {
      const fit = (size.height * design.width) / (size.width * design.height);
      const scale = spec.surface === "apparel" ? Math.min(1, fit) : Math.max(1, fit);
      return { position, images: [{ id: upload.id, x: 0.5, y: 0.5, scale: Math.round(scale * 1000) / 1000, angle: 0 }] };
    }),
  }));
  const t0 = Date.now();
  let product = await api<Product>("POST", `/shops/${shopId}/products.json`, {
    title: "Productline live test (safe to delete)",
    description: "<p>Created by scripts/printify-live-test.mts. Deleted at the end of the run.</p>",
    blueprint_id: item.blueprintId,
    print_provider_id: item.providerId,
    variants: item.variants.map((v) => ({ id: v.id, price: estimate, is_enabled: true })),
    print_areas,
  });
  console.log(`Created product ${product.id} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  summary.productId = product.id;

  try {
    const enabled = product.variants.filter((v) => v.is_enabled);
    const off = enabled.some((v) => v.cost > 0 && v.price !== retailCents(v.cost));
    if (off) {
      product = await api<Product>("PUT", `/shops/${shopId}/products/${product.id}.json`, {
        variants: product.variants.map((v) => ({ id: v.id, price: v.cost > 0 ? retailCents(v.cost) : v.price, is_enabled: v.is_enabled })),
      });
      console.log("Repriced every variant from its real cost.");
    }
    for (let i = 0; i < 10 && !product.images?.some((img) => img.src); i++) {
      await sleep(2000);
      product = await api<Product>("GET", `/shops/${shopId}/products/${product.id}.json`);
    }
    const pricing = product.variants.filter((v) => v.is_enabled).map((v) => ({ title: v.title, cost: v.cost, price: v.price }));
    summary.pricing = pricing;
    for (const v of pricing) console.log(`  ${v.title.padEnd(24)} cost ${usd(v.cost)}  price ${usd(v.price)}  margin ${usd(v.price - v.cost)}`);
    const images = (product.images ?? []).filter((img) => img.src);
    summary.mockups = images.length;
    summary.sampleMockups = images.slice(0, 3).map((img) => img.src);
    console.log(images.length ? `Mockups: ${images.length}. First: ${images[0].src}` : "No mockup URLs on the product yet.");
    if (images[0]) {
      const head = await fetch(images[0].src, { headers: { "User-Agent": UA } });
      summary.mockupFetch = head.status;
      console.log(`Mockup image fetch: HTTP ${head.status} ${head.headers.get("content-type") ?? ""}`);
    }
  } finally {
    if (flag("keep")) {
      console.log(`\n--keep: left product ${product.id} in the shop.`);
    } else {
      await api("DELETE", `/shops/${shopId}/products/${product.id}.json`);
      const gone = await api("GET", `/shops/${shopId}/products/${product.id}.json`).then(() => false, (err) => err instanceof HttpError && err.status === 404);
      summary.deleted = gone;
      console.log(`\nDeleted the test product${gone ? " (GET now 404s)" : ", but GET still returns it"}.`);
    }
  }
  finish();
} catch (err) {
  summary.error = err instanceof Error ? err.message : String(err);
  console.error(`\nFAILED: ${summary.error}`);
  finish();
  process.exit(1);
}

function finish() {
  mkdirSync(".printify-test", { recursive: true });
  writeFileSync(".printify-test/last-run.json", `${JSON.stringify(summary, null, 2)}\n`);
}
