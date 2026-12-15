import type { Shape } from "./config";

/**
 * Drawn product mockups. Used for mock mode, for blank previews, and for the landing hero.
 * Live mode shows Printify's own mockups (product.images[].src) instead.
 * Pure SVG strings, so they render in the browser as-is or through sharp on the server.
 */

const PAPER = "#efece6";
const INK = "#1d1c1a";

type Box = { x: number; y: number; w: number; h: number };

interface Drawn {
  /** The clip path the art is painted into. */
  clip: string;
  /** Where the art image is placed (sliced to cover). */
  art: Box;
  /** "slice" covers the art box; "meet" fits inside it (apparel). */
  fit: "slice" | "meet";
  /** Painted before the art. */
  under: string;
  /** Painted over the art: shading, rims, hardware. */
  over: string;
  /** The blank material when there is no art. */
  blank: string;
  shadow: { cx: number; cy: number; rx: number; ry: number };
}

function drawn(shape: Shape): Drawn {
  switch (shape) {
    case "poster": {
      const b = { x: 222, y: 92, w: 356, h: 475 };
      return {
        clip: `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/>`,
        art: b,
        fit: "slice",
        under: `<rect x="${b.x - 12}" y="${b.y - 12}" width="${b.w + 24}" height="${b.h + 24}" fill="${INK}" filter="url(#lift)"/>`,
        over: `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="url(#glare)"/>`,
        blank: "#faf9f6",
        shadow: { cx: 400, cy: 640, rx: 210, ry: 16 },
      };
    }
    case "mug": {
      const body = "M232 232 H528 V560 Q528 598 490 598 H270 Q232 598 232 560 Z";
      return {
        clip: `<path d="${body}"/>`,
        art: { x: 232, y: 232, w: 296, h: 366 },
        fit: "slice",
        under: `<path d="M526 300 C640 296 640 512 526 508" fill="none" stroke="#e7e4de" stroke-width="40" stroke-linecap="round"/><path d="M526 300 C640 296 640 512 526 508" fill="none" stroke="#fbfaf7" stroke-width="24" stroke-linecap="round"/>`,
        over: `<path d="${body}" fill="url(#cylinder)"/><rect x="232" y="228" width="296" height="10" rx="5" fill="#f7f6f2"/><rect x="232" y="236" width="296" height="3" fill="#00000014"/>`,
        blank: "#fbfaf7",
        shadow: { cx: 400, cy: 612, rx: 200, ry: 18 },
      };
    }
    case "tee": {
      const body = "M300 132 L214 166 L110 262 L176 356 L238 316 L238 690 L562 690 L562 316 L624 356 L690 262 L586 166 L500 132 C478 182 322 182 300 132 Z";
      return {
        clip: `<rect x="300" y="226" width="200" height="250"/>`,
        art: { x: 300, y: 226, w: 200, h: 250 },
        fit: "meet",
        under: `<path d="${body}" fill="#fbfaf7" stroke="#e2ded6" stroke-width="2" filter="url(#lift)"/><path d="M300 132 C322 182 478 182 500 132" fill="none" stroke="#e2ded6" stroke-width="10"/>`,
        over: `<path d="${body}" fill="url(#fold)"/>`,
        blank: "#fbfaf7",
        shadow: { cx: 400, cy: 708, rx: 200, ry: 14 },
      };
    }
    case "tote": {
      const b = { x: 226, y: 296, w: 348, h: 380 };
      return {
        clip: `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6"/>`,
        art: b,
        fit: "slice",
        under: `<path d="M300 300 C300 118 500 118 500 300" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="#f4f1ea" filter="url(#lift)"/>`,
        over: `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="url(#cloth)"/><rect x="${b.x}" y="${b.y}" width="${b.w}" height="14" fill="#00000018"/>`,
        blank: "#f4f1ea",
        shadow: { cx: 400, cy: 692, rx: 200, ry: 14 },
      };
    }
    case "pillow": {
      const body = "M178 182 Q400 214 622 182 Q590 400 622 618 Q400 586 178 618 Q210 400 178 182 Z";
      return {
        clip: `<path d="${body}"/>`,
        art: { x: 178, y: 182, w: 444, h: 436 },
        fit: "slice",
        under: `<path d="${body}" fill="#f4f1ea" filter="url(#lift)"/>`,
        over: `<path d="${body}" fill="url(#puff)"/>`,
        blank: "#f4f1ea",
        shadow: { cx: 400, cy: 636, rx: 220, ry: 16 },
      };
    }
    case "phone-case": {
      const b = { x: 282, y: 108, w: 236, h: 520 };
      return {
        clip: `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="44"/>`,
        art: b,
        fit: "slice",
        under: `<rect x="${b.x - 4}" y="${b.y - 4}" width="${b.w + 8}" height="${b.h + 8}" rx="48" fill="#26252280" filter="url(#lift)"/>`,
        over: `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="44" fill="url(#gloss)"/><rect x="302" y="128" width="96" height="104" rx="26" fill="#1b1b1a"/><circle cx="328" cy="156" r="17" fill="#2e2e2c" stroke="#555" stroke-width="2"/><circle cx="328" cy="204" r="17" fill="#2e2e2c" stroke="#555" stroke-width="2"/><circle cx="372" cy="180" r="17" fill="#2e2e2c" stroke="#555" stroke-width="2"/>`,
        blank: "#f2f0eb",
        shadow: { cx: 400, cy: 646, rx: 150, ry: 12 },
      };
    }
    case "sticker": {
      return {
        clip: `<rect x="232" y="232" width="336" height="336" rx="34" transform="rotate(-7 400 400)"/>`,
        art: { x: 232, y: 232, w: 336, h: 336 },
        fit: "slice",
        under: `<rect x="214" y="214" width="372" height="372" rx="48" fill="#ffffff" transform="rotate(-7 400 400)" filter="url(#lift)"/>`,
        over: `<rect x="214" y="214" width="372" height="372" rx="48" fill="url(#gloss)" transform="rotate(-7 400 400)"/>`,
        blank: "#f6f4ef",
        shadow: { cx: 400, cy: 612, rx: 180, ry: 12 },
      };
    }
  }
}

const DEFS = `
<filter id="lift" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#2b2620" flood-opacity=".18"/></filter>
<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>
<linearGradient id="cylinder" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".26"/><stop offset=".18" stop-color="#000" stop-opacity=".04"/><stop offset=".34" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".84" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
<linearGradient id="glare" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="gloss" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".38" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".08"/></linearGradient>
<linearGradient id="cloth" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".1"/><stop offset=".2" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>
<linearGradient id="fold" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".07"/><stop offset=".3" stop-color="#000" stop-opacity="0"/><stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".07"/></linearGradient>
<radialGradient id="puff" cx=".5" cy=".46" r=".62"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></radialGradient>`;

const escapeAttr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** An 800×800 product scene. `art` is any image href (a data URL works through sharp). */
export function mockupSvg(shape: Shape, art: string | null, background = PAPER): string {
  const d = drawn(shape);
  const fill = art
    ? `<image href="${escapeAttr(art)}" x="${d.art.x}" y="${d.art.y}" width="${d.art.w}" height="${d.art.h}" preserveAspectRatio="xMidYMid ${d.fit}" clip-path="url(#art)"/>`
    : `<g clip-path="url(#art)"><rect x="${d.art.x}" y="${d.art.y}" width="${d.art.w}" height="${d.art.h}" fill="${d.blank}"/></g>`;
  const s = d.shadow;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 800 800" width="800" height="800">
<defs>${DEFS}<clipPath id="art">${d.clip}</clipPath></defs>
<rect width="800" height="800" fill="${background}"/>
<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx}" ry="${s.ry}" fill="#2b2620" opacity=".16" filter="url(#soft)"/>
${d.under}${fill}${d.over}
</svg>`;
}

/** Render a scene to a JPEG data URL. Server only (sharp). */
export async function renderMockup(shape: Shape, artDataUrl: string | null, edge = 800, background?: string): Promise<string> {
  const sharp = (await import("sharp")).default;
  const svg = Buffer.from(mockupSvg(shape, artDataUrl, background));
  const jpeg = await sharp(svg, { density: Math.round(72 * (edge / 800)) }).resize(edge, edge).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}
