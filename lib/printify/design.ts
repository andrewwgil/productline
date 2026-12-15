import sharp from "sharp";
import type { Layout, Surface } from "./config";

/** Printify drops base64 uploads over 5 MB, so stay under it. */
const MAX_UPLOAD_BYTES = 4_600_000;
/** Longest edge of a print file. Printify scales placements, so this bounds memory, not quality. */
const MAX_EDGE = 4200;

export interface Design { bytes: Buffer; mime: "image/png" | "image/jpeg"; width: number; height: number; fileName: string }

const HEX = /^#[0-9a-f]{6}$/i;
const safeHex = (hex: string | undefined, fallback: string) => (hex && HEX.test(hex) ? hex : fallback);

/** Target pixel size for a placeholder, capped so the longest edge is MAX_EDGE. */
export function targetSize(width: number, height: number, cap = MAX_EDGE) {
  const w = Math.max(1, width || 3000);
  const h = Math.max(1, height || 3000);
  const k = Math.min(1, cap / Math.max(w, h));
  return { width: Math.max(64, Math.round(w * k)), height: Math.max(64, Math.round(h * k)) };
}

/**
 * Turn the artist's image into a print file for one placeholder.
 * placed:     the art centered on the background with a gallery margin (apparel: on transparent).
 * tiled:      a half-drop repeat of the art with a little air between tiles.
 * full-bleed: the art covers the whole area, center-cropped.
 */
export async function composeDesign(input: {
  source: Buffer;
  width: number;
  height: number;
  layout: Layout;
  surface: Surface;
  background?: string;
  name?: string;
}): Promise<Design> {
  const { width, height } = targetSize(input.width, input.height);
  const background = safeHex(input.background, "#f4efe6");
  const transparent = input.surface === "apparel";
  const layout: Layout = transparent ? "placed" : input.layout;
  const art = sharp(input.source, { failOn: "none", limitInputPixels: 60_000_000 }).rotate();

  let canvas: sharp.Sharp;
  if (layout === "full-bleed") {
    canvas = art.resize(width, height, { fit: "cover", position: "attention", kernel: "lanczos3" });
  } else if (layout === "placed") {
    const margin = transparent ? 0.06 : 0.11;
    const boxW = Math.round(width * (1 - margin * 2));
    const boxH = Math.round(height * (1 - margin * 2));
    const fitted = await art.resize(boxW, boxH, { fit: "inside", kernel: "lanczos3" }).png().toBuffer({ resolveWithObject: true });
    canvas = sharp({ create: { width, height, channels: 4, background: transparent ? { r: 0, g: 0, b: 0, alpha: 0 } : background } })
      .composite([{ input: fitted.data, left: Math.round((width - fitted.info.width) / 2), top: Math.round((height - fitted.info.height) / 2) }]);
  } else {
    canvas = await tile(art, width, height, background);
  }

  const name = (input.name || "productline").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "design";
  return encode(canvas, width, height, transparent, name);
}

async function tile(art: sharp.Sharp, width: number, height: number, background: string) {
  const short = Math.min(width, height);
  // Three to five repeats across the short side reads as a pattern, not a photo grid.
  const across = Math.max(3, Math.min(5, Math.round(short / 1100) + 2));
  const cell = Math.round(short / across);
  const gap = Math.round(cell * 0.08);
  const size = cell - gap;
  const unit = await art.resize(size, size, { fit: "cover", position: "attention" }).png().toBuffer();
  const overlays: Promise<sharp.OverlayOptions | null>[] = [];
  for (let col = 0, x = -cell / 2; x < width; col++, x += cell) {
    const drop = col % 2 === 0 ? 0 : cell / 2;
    for (let y = -cell + drop; y < height; y += cell) {
      overlays.push(placeTile(unit, size, Math.round(x + gap / 2), Math.round(y + gap / 2), width, height));
    }
  }
  const pieces = (await Promise.all(overlays)).filter((piece): piece is sharp.OverlayOptions => piece !== null);
  const flat = await sharp({ create: { width, height, channels: 3, background } }).composite(pieces).png().toBuffer();
  return sharp(flat);
}

/** sharp refuses overlays that hang off the canvas, so edge tiles are cropped to fit. */
async function placeTile(unit: Buffer, size: number, left: number, top: number, width: number, height: number): Promise<sharp.OverlayOptions | null> {
  const x0 = Math.max(0, left);
  const y0 = Math.max(0, top);
  const x1 = Math.min(width, left + size);
  const y1 = Math.min(height, top + size);
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  const whole = x0 === left && y0 === top && x1 === left + size && y1 === top + size;
  const input = whole ? unit : await sharp(unit).extract({ left: x0 - left, top: y0 - top, width: x1 - x0, height: y1 - y0 }).toBuffer();
  return { input, left: x0, top: y0 };
}

async function encode(canvas: sharp.Sharp, width: number, height: number, transparent: boolean, name: string): Promise<Design> {
  const base = await canvas.png().toBuffer();
  let scale = 1;
  for (let attempt = 0; attempt < 6; attempt++) {
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    const img = sharp(base).resize(w, h);
    const bytes = transparent
      ? await img.png({ compressionLevel: 9, palette: attempt > 2 }).toBuffer()
      : await img.flatten({ background: "#ffffff" }).jpeg({ quality: attempt ? 86 : 92, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer();
    if (bytes.length <= MAX_UPLOAD_BYTES || attempt === 5) {
      return { bytes, mime: transparent ? "image/png" : "image/jpeg", width: w, height: h, fileName: `${name}.${transparent ? "png" : "jpg"}` };
    }
    scale *= 0.8;
  }
  throw new Error("Could not fit the design under the upload limit.");
}

/** Render an SVG (the prize wheel's patterns) into a print file. */
export async function designFromSvg(svg: string, width: number, height: number, transparent: boolean, name: string): Promise<Design> {
  const rendered = sharp(Buffer.from(svg), { limitInputPixels: 60_000_000 }).resize(width, height);
  return encode(rendered, width, height, transparent, name);
}

/** A small JPEG data URL of a design, for the flat print thumbnail. */
export async function designPreview(bytes: Buffer, edge = 640): Promise<string> {
  const jpeg = await sharp(bytes).resize(edge, edge, { fit: "inside" }).flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}
