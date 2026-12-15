/**
 * Server-side prize build on Printify.
 * start: draw the spun pattern style in the spun palette, sized for the spun item, and upload it.
 * tick:  create the product around the upload (priced from real cost + markup), then wait for mockups.
 */
import { createFromUpload, isPrintifyMock, readyCard, shopItem, shopItems, uploadDesign } from "@/lib/printify";
import { designFromSvg, targetSize } from "@/lib/printify/design";
import { PATTERN_STYLES, patternSvg } from "@/lib/printify/patterns";
import { primaryPlaceholder } from "@/lib/printify/products";
import {
  PALETTES,
  TIERS,
  displayName,
  fitsTier,
  paletteColors,
  tierById,
  type Catalog,
  type PrizeCategory,
  type PrizeProduct,
  type TierId,
} from "./data";

type Phase = "pattern" | "product";

type Session = {
  spinId: string;
  phase: Phase;
  categoryId: string;
  categoryName: string;
  styleId: string;
  styleName: string;
  paletteName: string;
  colors: string[];
  uploadId?: string;
  width?: number;
  height?: number;
  productId?: string;
  waits: number;
  result?: PrizeProduct;
  failure?: string;
};

type Memory = { sessions: Map<string, Session>; locks: Map<string, Promise<unknown>> };
const memory: Memory = ((globalThis as { __prizeWheel?: Memory }).__prizeWheel ??= { sessions: new Map(), locks: new Map() });

const pollMs = () => (isPrintifyMock() ? 400 : 2500);

function priceNote(categories: PrizeCategory[], mock: boolean) {
  if (mock) return "Demo shop. Prices are typical Printify costs plus the markup in lib/printify/config.ts. A PRINTIFY_API_TOKEN prices from real costs.";
  const sources = new Set(categories.map((category) => category.priceSource));
  if (sources.has("estimate") && sources.has("observed")) return "Some prices come from Printify costs. The rest are estimates until a product of that kind is made.";
  if (sources.has("estimate")) return "Printify lists costs only on made products. These are estimates until the first one is built; every product is repriced from its real cost.";
  return "Prices are Printify's cost plus the shop markup.";
}

export async function loadCatalog(): Promise<Catalog> {
  const items = await shopItems();
  const categories: PrizeCategory[] = items.map((item) => ({
    categoryId: item.key,
    name: item.name,
    price: item.price,
    currency: "USD",
    priceSource: item.costSource,
  }));
  return {
    mock: isPrintifyMock(),
    priceNote: priceNote(categories, isPrintifyMock()),
    tiers: TIERS,
    categories,
    models: PATTERN_STYLES.map((style) => ({ modelId: style.id, name: style.name, synthetic: false })),
    palettes: PALETTES,
  };
}

export type SpinStart = { tier: TierId; categoryId: string; modelId?: string; paletteId: string };

function fail(message: string) {
  return { status: "failed" as const, error: message, mock: isPrintifyMock(), pollMs: pollMs() };
}

function running(session: Session) {
  return {
    status: "running" as const,
    spinId: session.spinId,
    phase: session.phase,
    jobId: session.productId ?? "",
    patternId: session.uploadId,
    width: session.width,
    height: session.height,
    mock: isPrintifyMock(),
    pollMs: pollMs(),
  };
}

export async function startSpin(input: SpinStart) {
  const tier = tierById(input.tier);
  if (!tier) return fail("Pick Under $20 or Under $50.");
  const catalog = await loadCatalog();
  const category = catalog.categories.find((item) => item.categoryId === input.categoryId);
  if (!category) return fail("That item is not on the wheel.");
  if (!fitsTier(category.price, tier.max)) return fail(`${category.name} is $${category.price}, outside ${tier.label}.`);
  const palette = catalog.palettes.find((item) => item.id === input.paletteId);
  if (!palette) return fail("That palette is not on the wheel.");
  const colors = paletteColors(palette.colors);
  if (!colors.length) return fail("That palette has no colors.");
  const style = PATTERN_STYLES.find((item) => item.id === input.modelId) ?? PATTERN_STYLES[0];

  const session: Session = {
    spinId: `spin-${crypto.randomUUID()}`,
    phase: "pattern",
    categoryId: category.categoryId,
    categoryName: category.name,
    styleId: style.id,
    styleName: displayName(style.name),
    paletteName: palette.name,
    colors,
    waits: 0,
  };
  memory.sessions.set(session.spinId, session);
  trimSessions();

  const item = await shopItem(category.categoryId);
  const holder = primaryPlaceholder(item);
  const size = targetSize(holder.width, holder.height, 3600);
  const apparel = item.surface === "apparel";
  const svg = patternSvg(style.id, colors, size.width, size.height, session.spinId, apparel);
  const design = await designFromSvg(svg, size.width, size.height, apparel, `${style.name} ${palette.name}`);
  const uploaded = await uploadDesign({ itemKey: item.key, design, title: session.styleName });
  session.uploadId = uploaded.uploadId;
  session.width = uploaded.width;
  session.height = uploaded.height;
  session.phase = "product";
  return running(session);
}

export type SpinTick = {
  spinId: string;
  phase?: Phase;
  jobId?: string;
  categoryId?: string;
  categoryName?: string;
  styleName?: string;
  paletteName?: string;
  colors?: string[];
  patternId?: string;
  width?: number;
  height?: number;
};

/** Rebuild a session another server instance started, from what the cabinet echoes back. */
function revive(body: SpinTick): Session | null {
  if (!body.spinId || !body.categoryId || !body.categoryName || !body.patternId) return null;
  const session: Session = {
    spinId: body.spinId,
    phase: "product",
    categoryId: body.categoryId,
    categoryName: body.categoryName,
    styleId: "",
    styleName: body.styleName || "Pattern",
    paletteName: body.paletteName || "Palette",
    colors: paletteColors(body.colors ?? []),
    uploadId: body.patternId,
    width: body.width,
    height: body.height,
    productId: body.jobId || undefined,
    waits: 0,
  };
  memory.sessions.set(session.spinId, session);
  return session;
}

async function advance(session: Session) {
  if (session.result) return { status: "succeeded" as const, product: session.result, mock: isPrintifyMock(), pollMs: pollMs() };
  if (session.failure) return fail(session.failure);
  if (!session.uploadId) return fail("The pattern never reached Printify. Spin again.");

  if (!session.productId) {
    const product = await createFromUpload({
      itemKey: session.categoryId,
      uploadId: session.uploadId,
      width: session.width ?? 0,
      height: session.height ?? 0,
      title: `${session.styleName} ${session.categoryName}`,
      description: `<p>${session.styleName} in ${session.paletteName}. Won on the Productline prize wheel.</p>`,
      tags: ["Productline", "Prize wheel", session.styleName, session.paletteName],
    });
    session.productId = product.id;
    return running(session);
  }

  const card = await readyCard(session.productId);
  if (!card) {
    session.waits += 1;
    if (session.waits < 12) return running(session);
    session.failure = "Printify made the product but has not attached mockups yet. Look for it in the shop.";
    return fail(session.failure);
  }
  session.result = {
    productId: card.productId,
    title: card.title,
    imageUrl: card.imageUrl,
    price: card.price,
    productUrl: card.productUrl,
    printifyUrl: card.printifyUrl,
    categoryName: session.categoryName,
    styleName: session.styleName,
    paletteName: session.paletteName,
    colors: session.colors,
  };
  return { status: "succeeded" as const, product: session.result, mock: isPrintifyMock(), pollMs: pollMs() };
}

export function tickSpin(body: SpinTick) {
  const session = memory.sessions.get(body.spinId) ?? revive(body);
  if (!session) return Promise.resolve(fail("That spin expired. Spin again."));
  const previous = memory.locks.get(session.spinId) ?? Promise.resolve();
  const run = previous.then(() => advance(session), () => advance(session));
  memory.locks.set(session.spinId, run.then(() => undefined, () => undefined));
  return run;
}

function trimSessions() {
  if (memory.sessions.size <= 40) return;
  for (const id of [...memory.sessions.keys()].slice(0, memory.sessions.size - 40)) {
    memory.sessions.delete(id);
    memory.locks.delete(id);
  }
}
