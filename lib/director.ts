import { shopItems, type ShopItem } from "./printify";
import type { Layout } from "./printify/config";
import { LINE_PRODUCTS, MAX_PORTFOLIO_IMAGES } from "./limits";
import { chatJSON, isOpenAIConfigured, openAIModel, type OpenAIContent } from "./openai";
import { paletteFromSources } from "./palette";
import { localTaste } from "./taste";
import type { LinePlan, PlanItem, Portfolio, TasteProfile } from "./types";

const HEX = /^#[0-9a-f]{6}$/i;
const PALETTE_COUNT = 8;

const SYSTEM = `You are the creative director of a print-on-demand studio. An artist hands you their portfolio. You read the work closely and plan a small product line that Printify will print using the artist's own images, unchanged. You do not invent new artwork: you choose which image goes on which product, and how it sits there.

Look hard at the images: medium and technique (ink line, gouache, risograph, photography, collage, digital vector), line quality, recurring subjects, composition, scale, color, mood. Everything you write must be specific to this artist. Generic phrases like "vibrant colors" or "unique style" are failures.

brandName: the artist's or studio's name if the text or images show it, otherwise a short name drawn from the work.
tagline: under 8 words.
brief: two sentences on what the work looks and feels like, the way a curator would say it.
palette: exactly 8 colors that are truly in the work, including the smaller accents, not only the dominant fields. Darkest ink first, background last. Use the measured pixel palette as ground truth for hex values, and give each color an evocative name.
motifs: 4 to 6 short concrete motifs that recur in the work.
voice: 3 adjectives, and a 2-sentence sample in the artist's own voice.

products: exactly ${LINE_PRODUCTS} products, each a different item from the list, chosen because the work suits that object.
image: the image number (1-based) printed on that product. Use as many different images as you can across the line.
layout: "placed" sets the image whole on a background color with a margin, like a gallery print. "tiled" repeats it as a half-drop pattern, which suits small motifs, textures and marks. "full-bleed" crops it to cover the surface, which suits dense, edge-to-edge work. Pick what flatters the image on that object. Each item lists the layouts it accepts.
background: a hex from your palette for the space around or between the art. Usually the paper or ground color.
design: one sentence on how the work sits on the product.
name: 2 to 4 words in the brand's voice. copy: one or two sentences, at most 30 words, that would sit on a product page.`;

type Directed = {
  brandName: string;
  tagline: string;
  brief: string;
  palette: { name: string; hex: string }[];
  motifs: string[];
  voice: { adjectives: string[]; sample: string };
  products: { item: string; image: number; layout: Layout; background: string; design: string; name: string; copy: string }[];
};

function schema(itemNames: string[]) {
  const str = { type: "string" };
  const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
  return obj({
    brandName: str,
    tagline: str,
    brief: str,
    palette: { type: "array", items: obj({ name: str, hex: str }) },
    motifs: { type: "array", items: str },
    voice: obj({ adjectives: { type: "array", items: str }, sample: str }),
    products: {
      type: "array",
      items: obj({
        item: { type: "string", enum: itemNames },
        image: { type: "integer" },
        layout: { type: "string", enum: ["placed", "tiled", "full-bleed"] },
        background: str,
        design: str,
        name: str,
        copy: str,
      }),
    },
  });
}

const titled = (value: string) => value.replace(/^\w/, (c) => c.toUpperCase());

function hexRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function sameColor(a: string, b: string) {
  const [ar, ag, ab] = hexRgb(a);
  const [br, bg, bb] = hexRgb(b);
  return (ar - br) ** 2 + (ag - bg) ** 2 + (ab - bb) ** 2 < 28 * 28;
}

/** Named colors first, then measured swatches that are actually different, up to eight, darkest first. */
function takePalette(named: { name: string; hex: string }[], measured: { name: string; hex: string }[]) {
  const out: { name: string; hex: string }[] = [];
  for (const swatch of [...named, ...measured]) {
    const hex = swatch.hex.trim();
    if (!HEX.test(hex) || out.some((have) => sameColor(have.hex, hex))) continue;
    out.push({ name: swatch.name.trim() || hex, hex });
    if (out.length >= PALETTE_COUNT) break;
  }
  return out.sort((a, b) => {
    const [ar, ag, ab] = hexRgb(a.hex);
    const [br, bg, bb] = hexRgb(b.hex);
    return (ar * 299 + ag * 587 + ab * 114) - (br * 299 + bg * 587 + bb * 114);
  });
}

/** The lightest palette color, used as paper. */
function ground(palette: { name: string; hex: string }[]) {
  return palette[palette.length - 1] ?? { name: "Cream", hex: "#f4efe6" };
}

function describe(item: ShopItem, layout: Layout, background: { name: string }) {
  const object = item.name.toLowerCase();
  if (layout === "full-bleed") return `The work printed edge to edge across the ${object}.`;
  if (layout === "tiled") return `The work repeated as a half-drop pattern on ${background.name.toLowerCase()}, across the ${object}.`;
  if (item.surface === "apparel") return `The work set whole on the chest of the ${object}.`;
  return `The work set whole on a field of ${background.name.toLowerCase()}, like a gallery print.`;
}

function makeItem(
  index: number,
  item: ShopItem,
  fields: { imageIndex: number; layout?: Layout; background?: string; design?: string; name: string; copy: string },
  palette: { name: string; hex: string }[],
): PlanItem {
  const layout = fields.layout && item.layouts.includes(fields.layout) ? fields.layout : item.defaultLayout;
  const bg = palette.find((swatch) => swatch.hex.toLowerCase() === fields.background?.toLowerCase()) ?? ground(palette);
  return {
    key: `item-${index}`,
    itemKey: item.key,
    itemName: item.name,
    imageIndex: fields.imageIndex,
    layout,
    background: bg.hex,
    design: layout === (fields.layout ?? item.defaultLayout) && fields.design?.trim() ? fields.design.trim() : describe(item, layout, bg),
    name: fields.name,
    copy: fields.copy,
    previewUrl: item.previewUrl,
    estimate: item.price,
  };
}

async function rulesPlan(p: Portfolio, items: ShopItem[]): Promise<LinePlan> {
  const rules = await localTaste(p);
  const { taste } = rules;
  const colors = taste.palette.slice(0, 3).map((swatch) => swatch.name.toLowerCase()).join(", ");
  const rank = (item: ShopItem) => { const i = rules.preferredItems.indexOf(item.key); return i < 0 ? 99 : i; };
  const chosen = [...items].sort((a, b) => rank(a) - rank(b)).slice(0, LINE_PRODUCTS);
  const plan = chosen.map((item, i) => {
    const motif = taste.motifs[i % Math.max(taste.motifs.length, 1)] ?? "the studio mark";
    return makeItem(i, item, {
      imageIndex: p.images.length ? i % p.images.length : 0,
      name: `${titled(motif)} ${item.name.split(" ").pop()}`,
      copy: `${taste.brandName}'s ${motif}, in ${colors}. Printed to order.`,
    }, taste.palette);
  });
  return { taste, items: plan, director: "rules" };
}

async function openAIPlan(p: Portfolio, items: ShopItem[], measured: { name: string; hex: string }[]): Promise<LinePlan> {
  const catalog = items.map((item) => `- ${item.name} (${item.blueprintTitle}; layouts: ${item.layouts.join(", ")}; about $${item.price})`).join("\n");
  const content: OpenAIContent[] = [{
    type: "text",
    text: [
      `Portfolio: ${p.url}`,
      `Title: ${p.title}`,
      p.description && `Description: ${p.description}`,
      p.text && `Page text: ${p.text.slice(0, 3000)}`,
      measured.length ? `Measured pixel palette: ${measured.map((c) => c.hex).join(", ")}` : "",
      `Items you can choose from:\n${catalog}`,
      `${p.images.length} portfolio images follow, numbered.`,
    ].filter(Boolean).join("\n"),
  }];
  p.images.forEach((url, i) => {
    content.push({ type: "text", text: `Image ${i + 1}:` });
    content.push({ type: "image_url", image_url: { url, detail: "low" } });
  });

  const out = await chatJSON<Directed>(SYSTEM, content, "product_line", schema(items.map((item) => item.name)));

  const palette = takePalette(out.palette, measured);
  const taste: TasteProfile = {
    brandName: out.brandName.trim() || "Studio",
    tagline: out.tagline.trim(),
    brief: out.brief.trim(),
    palette: palette.length >= 3 ? palette : measured.slice(0, PALETTE_COUNT),
    motifs: out.motifs.map((m) => m.trim()).filter(Boolean).slice(0, 6),
    voice: { adjectives: out.voice.adjectives.slice(0, 3), sample: out.voice.sample.trim() },
  };

  const used = new Set<string>();
  const plan: PlanItem[] = [];
  for (const product of out.products) {
    const item = items.find((it) => it.name === product.item);
    if (!item || used.has(item.key) || plan.length >= LINE_PRODUCTS) continue;
    used.add(item.key);
    const valid = Number.isInteger(product.image) && product.image >= 1 && product.image <= p.images.length;
    plan.push(makeItem(plan.length, item, {
      imageIndex: valid ? product.image - 1 : plan.length % Math.max(1, p.images.length),
      layout: product.layout,
      background: product.background,
      design: product.design,
      name: product.name.trim(),
      copy: product.copy.trim(),
    }, taste.palette));
  }
  if (!plan.length) throw new Error("OpenAI planned no usable products");
  return { taste, items: plan, director: "openai" };
}

/** Read the portfolio and plan the line. GPT directs when OPENAI_API_KEY is set; rules otherwise or on failure. */
export async function directLine(p: Portfolio): Promise<LinePlan & { notice?: string }> {
  const portfolio = { ...p, images: p.images.slice(0, MAX_PORTFOLIO_IMAGES) };
  const items = await shopItems();
  if (!isOpenAIConfigured()) return rulesPlan(portfolio, items);
  try {
    const measured = await paletteFromSources(portfolio.images, PALETTE_COUNT);
    return await openAIPlan(portfolio, items, measured);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.warn(`OpenAI director (${openAIModel()}) failed, using rules:`, reason);
    return { ...(await rulesPlan(portfolio, items)), notice: `GPT could not plan this line (${reason.slice(0, 160)}). Used rules instead.` };
  }
}
