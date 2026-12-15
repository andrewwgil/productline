import type { ShopItem } from "@/lib/printify/types";

export interface ImageCue {
  width: number;
  height: number;
  palette: string[];
  mood: string;
}

/** Singular, spoken label for the reveal. */
export function surpriseLabel(item: Pick<ShopItem, "label" | "name">) {
  return item.label || `a ${item.name.toLowerCase()}`;
}

export function revealLine(item: Pick<ShopItem, "label" | "name">, price: string | null) {
  const label = surpriseLabel(item);
  return price ? `Your surprise: ${label}, ${price}` : `Your surprise: ${label}`;
}

/** Higher when the item suits the picture. Floor is 1. */
export function itemWeight(item: Pick<ShopItem, "key">, image: ImageCue) {
  const ratio = image.width > 0 && image.height > 0 ? image.width / image.height : 1;
  const mood = (image.mood || "").toLowerCase();
  const wide = ratio > 1.25;
  const tall = ratio < 0.8;
  const square = !wide && !tall;
  const is = (...keys: string[]) => keys.includes(item.key);
  let weight = 1;
  if (wide && is("mug", "tote")) weight += 4;
  if (square && is("pillow", "sticker", "tote")) weight += 4;
  if (tall && is("poster", "phone-case")) weight += 4;
  if (/vivid|dark/.test(mood) && is("sticker", "phone-case", "tee")) weight += 3;
  if (/muted|soft|pale/.test(mood) && is("pillow", "poster", "mug")) weight += 3;
  return Math.max(1, weight);
}

/**
 * A surprise item from the curated catalog. The last three picks are skipped
 * while anything else remains.
 */
export function pickSurprise(items: ShopItem[], recent: string[], image: ImageCue, rng: () => number = Math.random): ShopItem {
  if (!items.length) throw new Error("The Printify catalog has no products right now.");
  const avoid = new Set(recent.filter(Boolean).slice(0, 3));
  let pool = items.filter((item) => !avoid.has(item.key));
  if (!pool.length) pool = items;
  const weights = pool.map((item) => itemWeight(item, image));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    cursor -= weights[i];
    if (cursor <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}
