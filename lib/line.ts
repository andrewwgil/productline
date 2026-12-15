import { parseDataUrl } from "./images";
import { makeProduct } from "./printify";
import type { PlanItem, ProductCard } from "./types";

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Make one planned product in the Printify shop, with the chosen portfolio image as its art. */
export async function makeLineItem(item: PlanItem, image: string, brandName: string): Promise<ProductCard> {
  const parsed = parseDataUrl(image);
  if (!parsed) throw new Error("The artwork for this product is missing. Start the line again.");
  const brand = brandName.trim() || "Studio";
  return makeProduct({
    itemKey: item.itemKey,
    source: parsed.bytes,
    layout: item.layout,
    background: item.background,
    title: `${item.name} · ${brand}`,
    description: [item.copy, item.design].filter(Boolean).map((line) => `<p>${escapeHtml(line)}</p>`).join(""),
    tags: [brand, item.itemName, "Productline"],
  });
}
