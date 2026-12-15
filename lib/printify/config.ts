/**
 * The one place to tune what Productline sells and what it charges.
 *
 * ITEMS is the curated set of Printify blueprints. Each item names a pinned
 * blueprint/provider pair we expect to exist, plus title patterns used to find
 * a replacement in /v1/catalog/blueprints.json when the pin is missing or renamed.
 *
 * Printify's catalog does not expose variant cost. Cost becomes real once a
 * product exists (product.variants[].cost, cents). Until then the estimate below
 * is used, and every created product is repriced from its real costs.
 *
 * No Node, Printify or sharp imports here, so client components can import it.
 */

/** Retail = max(cost × multiplier, cost + minProfit), rounded up to a whole dollar. */
export const MARKUP = {
  multiplier: 1.6,
  minProfitUsd: 4,
  /** Round retail up to this step, in USD. 1 means whole dollars. */
  roundToUsd: 1,
};

export type Layout = "placed" | "tiled" | "full-bleed";

/**
 * apparel: art on its own, transparent around it, never a full colored panel.
 * allover: the whole print area is covered (cut-and-sew, wraps, cases).
 * paper: a print that is covered edge to edge (posters, stickers).
 */
export type Surface = "apparel" | "allover" | "paper";

/** The silhouettes the mock mockup renderer knows how to draw. */
export type Shape = "poster" | "mug" | "tee" | "tote" | "pillow" | "phone-case" | "sticker";

export interface ItemSpec {
  key: Shape;
  /** Shop-facing name, e.g. "Ceramic Mug". */
  name: string;
  /** Spoken label for a surprise reveal, e.g. "a mug". */
  label: string;
  /** Pinned Printify ids. Verified at runtime against the title patterns. */
  pin: { blueprintId: number; providerId: number };
  /** Blueprint titles that count as this item, best first. */
  titles: RegExp[];
  /** Print providers to prefer for the blueprint, by title, best first. */
  providers: RegExp[];
  /** Variant choice: preferred colors (first that exists wins), sizes to keep, and a cap. */
  variants: { colors?: RegExp[]; sizes?: RegExp[]; max: number };
  surface: Surface;
  layouts: Layout[];
  defaultLayout: Layout;
  /** Typical Printify base cost in USD for the cheapest enabled variant. An estimate, not a quote. */
  estimateCostUsd: number;
  /** Words that point a prompt or a share at this item. */
  words: RegExp;
}

export const ITEMS: ItemSpec[] = [
  {
    key: "poster",
    name: "Matte Poster",
    label: "a poster",
    pin: { blueprintId: 282, providerId: 99 },
    titles: [/^matte vertical posters?$/i, /matte.*poster/i, /poster/i],
    providers: [/printify choice/i, /sensaria/i, /print pigeons/i],
    variants: { sizes: [/12.{0,6}x.{0,6}18|11.{0,6}x.{0,6}14|12.{0,6}x.{0,6}16/i, /18.{0,6}x.{0,6}24/i, /24.{0,6}x.{0,6}36/i], max: 3 },
    surface: "paper",
    layouts: ["placed", "full-bleed", "tiled"],
    defaultLayout: "placed",
    estimateCostUsd: 7,
    words: /poster|print|wall|frame|art print/i,
  },
  {
    key: "mug",
    name: "Ceramic Mug",
    label: "a mug",
    pin: { blueprintId: 68, providerId: 1 },
    titles: [/^mug 11oz$/i, /^ceramic mug/i, /mug.*11\s?oz/i, /\bmug\b/i],
    providers: [/printify choice/i, /duplium/i, /district photo/i],
    variants: { sizes: [/11\s?oz/i, /15\s?oz/i], colors: [/^white$/i], max: 2 },
    surface: "allover",
    layouts: ["tiled", "placed", "full-bleed"],
    defaultLayout: "tiled",
    estimateCostUsd: 4.8,
    words: /mug|coffee|cup|tea/i,
  },
  {
    key: "tee",
    name: "Cotton Tee",
    label: "a tee",
    pin: { blueprintId: 12, providerId: 99 },
    titles: [/^unisex jersey short sleeve tee$/i, /jersey short sleeve tee/i, /unisex.*tee/i],
    providers: [/printify choice/i, /monster digital/i, /swiftpod/i],
    variants: { colors: [/^white$/i, /^natural$/i, /^vintage white$/i], sizes: [/^s$/i, /^m$/i, /^l$/i, /^xl$/i, /^2xl$/i], max: 5 },
    surface: "apparel",
    layouts: ["placed"],
    defaultLayout: "placed",
    estimateCostUsd: 9.5,
    words: /\btee\b|t-?shirt|shirt|apparel|wear/i,
  },
  {
    key: "tote",
    name: "All-Over Tote",
    label: "a tote bag",
    pin: { blueprintId: 553, providerId: 10 },
    titles: [/^tote bag \(aop\)$/i, /tote bag.*aop/i, /\btote\b/i],
    providers: [/mww/i, /printify choice/i],
    variants: { sizes: [/16.{0,6}x.{0,6}16|18.{0,6}x.{0,6}18/i], colors: [/^black$/i], max: 2 },
    surface: "allover",
    layouts: ["tiled", "full-bleed", "placed"],
    defaultLayout: "tiled",
    estimateCostUsd: 13,
    words: /tote|bag|market/i,
  },
  {
    key: "pillow",
    name: "Square Pillow",
    label: "a pillow",
    pin: { blueprintId: 220, providerId: 10 },
    titles: [/^spun polyester square pillow$/i, /square pillow/i, /\bpillow\b/i],
    providers: [/mww/i, /printify choice/i],
    variants: { sizes: [/18.{0,6}x.{0,6}18/i, /16.{0,6}x.{0,6}16|14.{0,6}x.{0,6}14/i, /20.{0,6}x.{0,6}20/i], max: 3 },
    surface: "allover",
    layouts: ["tiled", "full-bleed", "placed"],
    defaultLayout: "tiled",
    estimateCostUsd: 15,
    words: /pillow|cushion|sofa|couch/i,
  },
  {
    key: "phone-case",
    name: "Tough Phone Case",
    label: "a phone case",
    pin: { blueprintId: 421, providerId: 23 },
    titles: [/^tough phone cases?$/i, /tough.*case/i, /phone case/i],
    providers: [/woyc/i, /printify choice/i],
    variants: { sizes: [/iphone 16 pro$/i, /iphone 16$/i, /iphone 15 pro$/i, /iphone 15$/i, /iphone 14$/i, /galaxy s24/i], colors: [/glossy/i], max: 6 },
    surface: "allover",
    layouts: ["full-bleed", "tiled"],
    defaultLayout: "full-bleed",
    estimateCostUsd: 10.5,
    words: /phone|case|iphone|galaxy/i,
  },
  {
    key: "sticker",
    name: "Kiss-Cut Sticker",
    label: "a sticker",
    pin: { blueprintId: 400, providerId: 99 },
    titles: [/^kiss-cut stickers$/i, /kiss-?cut sticker/i, /sticker/i],
    providers: [/printify choice/i, /stickerapp/i],
    variants: { sizes: [/3.{0,6}x.{0,6}3/i, /4.{0,6}x.{0,6}4/i, /6.{0,6}x.{0,6}6|5\.5.{0,6}x.{0,6}5\.5/i], colors: [/^white$/i], max: 3 },
    surface: "paper",
    layouts: ["placed", "full-bleed"],
    defaultLayout: "full-bleed",
    estimateCostUsd: 2.2,
    words: /sticker|laptop|decal/i,
  },
];

export function itemSpec(key: string): ItemSpec | undefined {
  return ITEMS.find((item) => item.key === key);
}

/** Retail in cents for a fulfillment cost in cents. */
export function retailCents(costCents: number): number {
  const cost = Math.max(0, Math.round(costCents));
  const marked = Math.max(cost * MARKUP.multiplier, cost + MARKUP.minProfitUsd * 100);
  const step = Math.max(1, Math.round(MARKUP.roundToUsd * 100));
  return Math.ceil(marked / step) * step;
}

export function retailUsd(costUsd: number): number {
  return retailCents(costUsd * 100) / 100;
}
