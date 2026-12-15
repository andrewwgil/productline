/**
 * Prize-wheel catalog data shared by the server route and the cabinet.
 * No Node or Printify calls in this file.
 */

export const TAU = Math.PI * 2;

export type TierId = "20" | "50";
export type PriceSource = "observed" | "estimate";

export const TIERS: { id: TierId; label: string; max: number }[] = [
  { id: "20", label: "Under $20", max: 20 },
  { id: "50", label: "Under $50", max: 50 },
];

export type PrizeCategory = {
  /** A curated item key from lib/printify/config.ts. */
  categoryId: string;
  name: string;
  /** Retail USD (cost + markup) used to filter the item wheel. */
  price: number;
  currency: string;
  /**
   * `observed`: from a product Printify built, so the cost is real.
   * `estimate`: the item's estimateCostUsd in lib/printify/config.ts, plus markup.
   */
  priceSource: PriceSource;
};

/** A pattern style from lib/printify/patterns.ts. */
export type PrizeModel = { modelId: string; name: string; synthetic: boolean };
export type PrizePalette = { id: string; name: string; colors: string[] };

export type Catalog = {
  mock: boolean;
  priceNote: string;
  tiers: typeof TIERS;
  categories: PrizeCategory[];
  models: PrizeModel[];
  palettes: PrizePalette[];
};

export type PrizeProduct = {
  productId: string;
  title: string;
  imageUrl: string;
  price: { amount: number; currency: string } | null;
  /** This site's page for the product. */
  productUrl: string;
  /** The product in the Printify editor, live mode only. */
  printifyUrl: string | null;
  categoryName: string;
  styleName: string;
  paletteName: string;
  colors: string[];
};

/** "Under $20" / "Under $50": the price must be strictly below the cap. */
export function fitsTier(amount: number, max: number) {
  return Number.isFinite(amount) && amount < max;
}

export function tierById(id: string) {
  return TIERS.find((tier) => tier.id === id);
}

export function mod(value: number, n: number) {
  return ((value % n) + n) % n;
}

/**
 * Wheel rotation that parks segment `index` under the top pointer.
 * Segment 0 sits on +X and angles increase counter-clockwise, matching the wheel texture.
 * The spin always travels forward.
 */
export function forwardLanding(current: number, index: number, count: number, extraTurns: number) {
  if (count < 1) return current;
  const slice = TAU / count;
  const desired = mod(Math.PI / 2 - (index + 0.5) * slice, TAU);
  let delta = desired - mod(current, TAU);
  if (delta < 0.001) delta += TAU;
  const turns = Math.max(0, extraTurns);
  return current + turns * TAU + delta;
}

export function displayName(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return trimmed;
  if (/\s/.test(trimmed) && /[A-Z]/.test(trimmed)) return trimmed;
  return trimmed.replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export const PALETTES: PrizePalette[] = [
  { id: "marquee-neon", name: "Marquee Neon", colors: ["#ff2bd6", "#3dfff2", "#ffe56a", "#1a0a24", "#ff6b3d"] },
  { id: "midnight-velvet", name: "Midnight Velvet", colors: ["#2a1848", "#6b2d5b", "#c9a36a", "#f3e6d0", "#140e18"] },
  { id: "citrus-peel", name: "Citrus Peel", colors: ["#f26b1d", "#f2c14e", "#5c8a3a", "#fff4e0", "#7a2e12"] },
  { id: "ink-ivory", name: "Ink and Ivory", colors: ["#14120f", "#f4efe6", "#5c564c", "#b7a99a", "#8c2f2f"] },
  { id: "riviera", name: "Riviera", colors: ["#1f6f8b", "#f26d6d", "#f4d7b0", "#f7f3ea", "#0e3a4a"] },
  { id: "forest-floor", name: "Forest Floor", colors: ["#2f4a34", "#8a9a5b", "#c4a46a", "#6b3e2e", "#e7e1d1"] },
  { id: "rouge-atelier", name: "Rouge Atelier", colors: ["#8e1d2c", "#e7b7b0", "#1c1a17", "#d4a054", "#f6f1ea"] },
  { id: "porcelain", name: "Porcelain", colors: ["#d7e4ea", "#e7c1c8", "#b7c7b0", "#f7f5f2", "#6d7c8a"] },
];

export const CARNIVAL = ["#c81d4a", "#f2c14e", "#1f7a6b", "#e07a2f", "#3d4c9e", "#d4527a", "#7a2ea0", "#efe6d4", "#0e6b8a", "#b6432f"];

const HEX = /^#[0-9a-f]{6}$/i;

export function paletteColors(colors: string[]) {
  return colors.filter((hex) => HEX.test(hex)).slice(0, 6);
}
