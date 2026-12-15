// Draws the landing-page hero tiles from the prize wheel's pattern styles and the mockup renderer.
// Run: node --experimental-strip-types scripts/make-hero.mts
// Swap these for real Printify mockups (product.images[].src) once a shop has products you like.
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { patternSvg } from "../lib/printify/patterns.ts";
import { mockupSvg } from "../lib/printify/mockup.ts";

const PALETTES: Record<string, string[]> = {
  "citrus-peel": ["#f26b1d", "#f2c14e", "#5c8a3a", "#fff4e0", "#7a2e12"],
  riviera: ["#1f6f8b", "#f26d6d", "#f4d7b0", "#f7f3ea", "#0e3a4a"],
  "ink-ivory": ["#14120f", "#f4efe6", "#5c564c", "#b7a99a", "#8c2f2f"],
  "forest-floor": ["#2f4a34", "#8a9a5b", "#c4a46a", "#6b3e2e", "#e7e1d1"],
  "marquee-neon": ["#ff2bd6", "#3dfff2", "#ffe56a", "#1a0a24", "#ff6b3d"],
  "rouge-atelier": ["#8e1d2c", "#e7b7b0", "#1c1a17", "#d4a054", "#f6f1ea"],
  porcelain: ["#d7e4ea", "#e7c1c8", "#b7c7b0", "#f7f5f2", "#6d7c8a"],
  "midnight-velvet": ["#2a1848", "#6b2d5b", "#c9a36a", "#f3e6d0", "#140e18"],
};

type Tile = { shape: "pillow" | "mug" | "poster" | "tote" | "sticker" | "phone-case" | "tee"; style: string; palette: string; title: string; bg: string };

const TILES: Tile[] = [
  { shape: "pillow", style: "arches", palette: "citrus-peel", title: "Rainbow Arches Square Pillow", bg: "#f1ebe1" },
  { shape: "mug", style: "waves", palette: "riviera", title: "Wavy Lines Ceramic Mug", bg: "#e9eef0" },
  { shape: "poster", style: "bauhaus", palette: "ink-ivory", title: "Bauhaus Blocks Matte Poster", bg: "#efece6" },
  { shape: "tote", style: "terrazzo", palette: "forest-floor", title: "Terrazzo All-Over Tote", bg: "#ece9df" },
  { shape: "sticker", style: "sunburst", palette: "marquee-neon", title: "Sunburst Kiss-Cut Sticker", bg: "#f3eef4" },
  { shape: "phone-case", style: "memphis", palette: "rouge-atelier", title: "Memphis Confetti Phone Case", bg: "#f4ece8" },
  { shape: "tee", style: "rings", palette: "porcelain", title: "Op Art Rings Cotton Tee", bg: "#e8edf0" },
  { shape: "pillow", style: "scallop", palette: "midnight-velvet", title: "Scallop Square Pillow", bg: "#ede8ee" },
];

const out: { title: string; imageUrl: string; href: string }[] = [];
for (const [i, tile] of TILES.entries()) {
  const tee = tile.shape === "tee";
  const art = await sharp(Buffer.from(patternSvg(tile.style, PALETTES[tile.palette], 900, 900, tile.title, tee))).png().toBuffer();
  const svg = mockupSvg(tile.shape, `data:image/png;base64,${art.toString("base64")}`, tile.bg);
  const name = `hero-${String(i + 1).padStart(2, "0")}.jpg`;
  await sharp(Buffer.from(svg), { density: 108 }).resize(600, 600).jpeg({ quality: 84, mozjpeg: true }).toFile(`public/hero/${name}`);
  out.push({ title: tile.title, imageUrl: `/hero/${name}`, href: "/arcade" });
}
writeFileSync("public/hero/products.json", `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${out.length} hero tiles`);
