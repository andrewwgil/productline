import type { Layout } from "@/lib/printify/config";
import { itemSpec } from "@/lib/printify/config";
import type { ShopItem } from "@/lib/printify/types";

/**
 * The item the person asked for, or the one their words name.
 * Square Pillow when nothing matches.
 */
export function chooseItem(items: ShopItem[], prompt: string, key?: string | null): ShopItem {
  if (!items.length) throw new Error("The Printify catalog has no products right now.");
  if (key) {
    const chosen = items.find((item) => item.key === key);
    if (!chosen) throw new Error("That product is not available.");
    return chosen;
  }
  const text = prompt.toLowerCase();
  if (text.trim()) {
    const named = items.find((item) => itemSpec(item.key)?.words.test(text));
    if (named) return named;
  }
  return items.find((item) => item.key === "pillow") ?? items[0];
}

/** "as a pattern" tiles, "edge to edge" covers, "framed" places. Otherwise the item's default. */
export function layoutFromPrompt(prompt: string, item: ShopItem): Layout {
  const text = prompt.toLowerCase();
  const wanted: Layout | null = /pattern|repeat|tile|all ?over/.test(text)
    ? "tiled"
    : /full|bleed|edge to edge|cover/.test(text)
      ? "full-bleed"
      : /frame|framed|centered|gallery|placed/.test(text)
        ? "placed"
        : null;
  return wanted && item.layouts.includes(wanted) ? wanted : item.defaultLayout;
}
