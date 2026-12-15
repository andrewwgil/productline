import { readFileSync, writeFileSync } from "fs";
import { ITEMS, retailCents, type ItemSpec } from "./config";
import { PrintifyError, getBlueprint, isPrintifyMock, listBlueprints, listProducts, listProviders, listVariants } from "./client";
import type { PfBlueprint, PfCatalogVariant, ShopItem } from "./types";
import { pickVariants } from "./variants";

export { pickVariants };

const CACHE_FILE = "/tmp/productline-printify-catalog.json";
const COST_FILE = "/tmp/productline-printify-costs.json";
const TTL_MS = 12 * 60 * 60_000;

type Resolved = Omit<ShopItem, "cost" | "costSource" | "price">;
type Memory = { at: number; mock: boolean; items: Resolved[]; loading?: Promise<Resolved[]>; costs: Map<string, number>; costsLoaded: boolean; seeded: boolean };

const memory: Memory = ((globalThis as { __printifyCatalog?: Memory }).__printifyCatalog ??= {
  at: 0, mock: true, items: [], costs: new Map(), costsLoaded: false, seeded: false,
});

function readJson<T>(file: string): T | null {
  try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return null; }
}
function writeJson(file: string, value: unknown) {
  try { writeFileSync(file, JSON.stringify(value)); } catch { /* read-only or ephemeral fs */ }
}

function loadCosts() {
  if (memory.costsLoaded) return;
  memory.costsLoaded = true;
  if (isPrintifyMock()) return;
  for (const [key, cents] of Object.entries(readJson<Record<string, number>>(COST_FILE) ?? {})) {
    if (Number.isFinite(cents) && cents > 0) memory.costs.set(key, cents);
  }
}

/** The cheapest enabled variant's real cost, in cents, from a product Printify built. */
export function rememberCost(itemKey: string, costCents: number) {
  if (!Number.isFinite(costCents) || costCents <= 0) return;
  memory.costs.set(itemKey, costCents);
  if (!isPrintifyMock()) writeJson(COST_FILE, Object.fromEntries(memory.costs));
}

const matches = (patterns: RegExp[], value: string) => patterns.findIndex((pattern) => pattern.test(value));

async function resolveOne(spec: ItemSpec, blueprints: () => Promise<PfBlueprint[]>): Promise<Resolved | null> {
  let blueprint: PfBlueprint | null = null;
  try {
    const pinned = await getBlueprint(spec.pin.blueprintId);
    if (matches(spec.titles, pinned.title) >= 0) blueprint = pinned;
  } catch (err) {
    if (!(err instanceof PrintifyError) || err.status !== 404) throw err;
  }
  if (!blueprint) {
    const all = await blueprints();
    for (const pattern of spec.titles) {
      blueprint = all.find((bp) => pattern.test(bp.title)) ?? null;
      if (blueprint) break;
    }
  }
  if (!blueprint) return null;

  const providers = await listProviders(blueprint.id);
  const ordered = [
    ...(blueprint.id === spec.pin.blueprintId ? providers.filter((p) => p.id === spec.pin.providerId) : []),
    ...spec.providers.flatMap((pattern) => providers.filter((p) => pattern.test(p.title))),
    ...providers,
  ].filter((p, i, list) => list.findIndex((q) => q.id === p.id) === i);

  for (const provider of ordered.slice(0, 3)) {
    const { variants } = await listVariants(blueprint.id, provider.id).catch(() => ({ variants: [] as PfCatalogVariant[] }));
    const chosen = pickVariants(spec, variants);
    if (!chosen.length) continue;
    return {
      key: spec.key,
      name: spec.name,
      label: spec.label,
      blueprintId: blueprint.id,
      blueprintTitle: blueprint.title,
      brand: blueprint.brand,
      model: blueprint.model,
      providerId: provider.id,
      providerName: provider.title,
      variants: chosen,
      surface: spec.surface,
      layouts: spec.layouts,
      defaultLayout: spec.defaultLayout,
      previewUrl: blueprint.images?.[0] ?? null,
    };
  }
  return null;
}

async function resolveAll(): Promise<Resolved[]> {
  const mock = isPrintifyMock();
  if (memory.items.length && memory.mock === mock && Date.now() - memory.at < TTL_MS) return memory.items;
  if (!mock) {
    const cached = readJson<{ at: number; items: Resolved[] }>(CACHE_FILE);
    if (cached?.items?.length && Date.now() - cached.at < TTL_MS) {
      Object.assign(memory, { at: cached.at, mock, items: cached.items });
      return cached.items;
    }
  }
  memory.loading ??= (async () => {
    let all: Promise<PfBlueprint[]> | null = null;
    const blueprints = () => (all ??= listBlueprints());
    const items: Resolved[] = [];
    // Sequential: the catalog shares a 100 requests/minute budget.
    for (const spec of ITEMS) {
      try {
        const item = await resolveOne(spec, blueprints);
        if (item) items.push(item);
        else console.warn(`printify catalog: no blueprint found for ${spec.key}`);
      } catch (err) {
        console.warn(`printify catalog: ${spec.key} failed:`, err instanceof Error ? err.message : err);
      }
    }
    if (!items.length) throw new Error("Printify returned none of the curated products. Check the token and the catalog.");
    Object.assign(memory, { at: Date.now(), mock, items });
    if (!mock) writeJson(CACHE_FILE, { at: memory.at, items });
    return items;
  })().finally(() => { memory.loading = undefined; });
  return memory.loading;
}

/** Learn real costs from products already in the shop, once per process. */
async function seedCosts(items: Resolved[]) {
  if (memory.seeded || isPrintifyMock()) return;
  memory.seeded = true;
  try {
    const { data } = await listProducts(1);
    for (const product of data ?? []) {
      const item = items.find((it) => it.blueprintId === product.blueprint_id && it.providerId === product.print_provider_id);
      if (!item || memory.costs.has(item.key)) continue;
      const costs = product.variants.filter((v) => v.is_enabled && v.cost > 0).map((v) => v.cost);
      if (costs.length) rememberCost(item.key, Math.min(...costs));
    }
  } catch { /* the estimate stays */ }
}

function priced(item: Resolved): ShopItem {
  const spec = ITEMS.find((it) => it.key === item.key);
  const observed = memory.costs.get(item.key);
  const cents = observed ?? Math.round((spec?.estimateCostUsd ?? 10) * 100);
  return { ...item, cost: cents / 100, costSource: observed ? "observed" : "estimate", price: retailCents(cents) / 100 };
}

/** The curated items, resolved and priced. Cached for 12 hours. */
export async function shopItems(): Promise<ShopItem[]> {
  loadCosts();
  const items = await resolveAll();
  await Promise.race([seedCosts(items), new Promise((resolve) => setTimeout(resolve, 2500))]);
  return items.map(priced);
}

export async function shopItem(key: string): Promise<ShopItem> {
  const item = (await shopItems()).find((it) => it.key === key);
  if (!item) throw new Error(`${key} is not in the shop's catalog right now.`);
  return item;
}

export async function itemForBlueprint(blueprintId: number, providerId: number): Promise<ShopItem | undefined> {
  const items = await shopItems().catch(() => [] as ShopItem[]);
  return items.find((it) => it.blueprintId === blueprintId && it.providerId === providerId) ?? items.find((it) => it.blueprintId === blueprintId);
}
