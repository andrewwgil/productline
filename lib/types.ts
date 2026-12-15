import type { Layout } from "./printify/config";

/** A scraped site or an upload. Images are normalized JPEG data URLs. */
export interface Portfolio { url: string; title: string; description: string; text: string; images: string[] }

export interface TasteProfile {
  brandName: string;
  tagline: string;
  /** One or two sentences on what the work looks and feels like. */
  brief: string;
  palette: { name: string; hex: string }[];
  motifs: string[];
  voice: { adjectives: string[]; sample: string };
}

/** One product the director wants Printify to make from the artist's own work. */
export interface PlanItem {
  key: string;
  /** A curated item key from lib/printify/config.ts, e.g. "mug". */
  itemKey: string;
  itemName: string;
  /** Index into the selected portfolio images: the artwork printed on this product. */
  imageIndex: number;
  layout: Layout;
  /** Background for placed and tiled layouts, from the palette. */
  background: string;
  /** One line on how the work sits on the product. */
  design: string;
  name: string;
  copy: string;
  /** A blank photo of the item, shown before the product is made. */
  previewUrl: string | null;
  /** Retail estimate before Printify reports real cost. */
  estimate: number | null;
}

export interface LinePlan { taste: TasteProfile; items: PlanItem[]; director: "openai" | "rules" }

/** A Printify product, as the storefront shows it. Money is in dollars. */
export interface ProductCard {
  productId: string;
  title: string;
  imageUrl: string;
  images: string[];
  price: { amount: number; currency: string } | null;
  /** Printify's fulfillment cost for the cheapest enabled variant. */
  cost: { amount: number; currency: string } | null;
  /** The print provider. */
  maker: string | null;
  itemKey: string | null;
  itemName: string | null;
  /** The flat print file, shown as an extra thumbnail. */
  patternImageUrl?: string | null;
  intro?: string;
  specs?: { label: string; value: string }[];
  /** This site's page for the product. */
  productUrl: string;
  /** The product in the Printify editor (live mode only). */
  printifyUrl: string | null;
  /** The listing on the sales channel, once published. */
  storeUrl: string | null;
  publishing: boolean;
  mock: boolean;
}
