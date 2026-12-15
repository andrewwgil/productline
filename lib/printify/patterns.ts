/**
 * Procedural surface patterns for the prize wheel's "style" spin.
 * Printify prints artwork, it does not invent it, so the wheel draws its own:
 * a style (the geometry) in a palette (the color spin), rendered to a print file with sharp.
 * Pure functions that return SVG; no Node imports.
 */

export interface PatternStyle { id: string; name: string }

export const PATTERN_STYLES: PatternStyle[] = [
  { id: "bauhaus", name: "Bauhaus Blocks" },
  { id: "memphis", name: "Memphis Confetti" },
  { id: "dots", name: "Polka Dot" },
  { id: "gingham", name: "Gingham" },
  { id: "breton", name: "Breton Stripe" },
  { id: "terrazzo", name: "Terrazzo" },
  { id: "waves", name: "Wavy Lines" },
  { id: "checks", name: "Checkerboard" },
  { id: "sunburst", name: "Sunburst" },
  { id: "rings", name: "Op Art Rings" },
  { id: "scallop", name: "Scallop" },
  { id: "arches", name: "Rainbow Arches" },
];

function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function luminance(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114;
}

/** Ground is the lightest color, ink the darkest, accents the rest. */
function roles(colors: string[]) {
  const sorted = [...colors].sort((a, b) => luminance(b) - luminance(a));
  const ground = sorted[0] ?? "#f4efe6";
  const ink = sorted[sorted.length - 1] ?? "#1d1c1a";
  const accents = sorted.slice(1, -1);
  return { ground, ink, accents: accents.length ? accents : [ink] };
}

const f = (n: number) => Math.round(n * 10) / 10;

/**
 * A full-canvas SVG for `style` in `colors`, sized width×height pixels.
 * `badge` clips it to a circle on transparent, for apparel where a full panel would read as a rectangle.
 */
export function patternSvg(styleId: string, colors: string[], width: number, height: number, seed = styleId, badge = false): string {
  const r = rng(`${seed}:${colors.join("")}`);
  const { ground, ink, accents } = roles(colors);
  const all = [ink, ...accents];
  const pick = () => all[Math.floor(r() * all.length)];
  const u = Math.min(width, height) / 7;
  const out: string[] = [];

  switch (styleId) {
    case "bauhaus": {
      for (let y = 0; y < height; y += u) for (let x = 0; x < width; x += u) {
        const c = pick();
        const k = Math.floor(r() * 5);
        const rot = Math.floor(r() * 4) * 90;
        const cx = x + u / 2, cy = y + u / 2;
        if (k === 0) out.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(u)}" height="${f(u)}" fill="${c}"/>`);
        if (k === 1) out.push(`<path d="M${f(x)} ${f(y)} h${f(u)} a${f(u)} ${f(u)} 0 0 1 ${f(-u)} ${f(u)} z" fill="${c}" transform="rotate(${rot} ${f(cx)} ${f(cy)})"/>`);
        if (k === 2) out.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(u * 0.42)}" fill="${c}"/>`);
        if (k === 3) out.push(`<path d="M${f(x)} ${f(y + u)} a${f(u / 2)} ${f(u / 2)} 0 0 1 ${f(u)} 0 z" fill="${c}" transform="rotate(${rot} ${f(cx)} ${f(cy)})"/>`);
        if (k === 4) out.push(`<path d="M${f(x)} ${f(y)} L${f(x + u)} ${f(y + u)} L${f(x)} ${f(y + u)} z" fill="${c}" transform="rotate(${rot} ${f(cx)} ${f(cy)})"/>`);
      }
      break;
    }
    case "memphis": {
      const n = Math.round((width * height) / (u * u) * 2.2);
      for (let i = 0; i < n; i++) {
        const x = r() * width, y = r() * height, s = u * (0.18 + r() * 0.22), c = pick(), rot = Math.floor(r() * 360);
        const k = Math.floor(r() * 4);
        if (k === 0) out.push(`<path d="M${f(x - s)} ${f(y)} q${f(s / 2)} ${f(-s)} ${f(s)} 0 t${f(s)} 0 t${f(s)} 0" fill="none" stroke="${c}" stroke-width="${f(s * 0.22)}" stroke-linecap="round" transform="rotate(${rot} ${f(x)} ${f(y)})"/>`);
        if (k === 1) out.push(`<path d="M${f(x)} ${f(y - s)} L${f(x + s)} ${f(y + s * 0.8)} L${f(x - s)} ${f(y + s * 0.8)} z" fill="${c}" transform="rotate(${rot} ${f(x)} ${f(y)})"/>`);
        if (k === 2) out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(s * 0.45)}" fill="${c}"/>`);
        if (k === 3) out.push(`<rect x="${f(x - s)}" y="${f(y - s * 0.15)}" width="${f(s * 2)}" height="${f(s * 0.3)}" rx="${f(s * 0.15)}" fill="${c}" transform="rotate(${rot} ${f(x)} ${f(y)})"/>`);
      }
      break;
    }
    case "dots": {
      const step = u * 0.9;
      let row = 0;
      for (let y = 0; y < height + step; y += step * 0.866, row++) for (let x = row % 2 ? step / 2 : 0; x < width + step; x += step) {
        out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(step * 0.22)}" fill="${all[(row + Math.round(x / step)) % all.length]}"/>`);
      }
      break;
    }
    case "gingham": {
      const s = u * 0.5, c = accents[0] ?? ink;
      for (let x = 0; x < width; x += s * 2) out.push(`<rect x="${f(x)}" y="0" width="${f(s)}" height="${height}" fill="${c}" opacity=".45"/>`);
      for (let y = 0; y < height; y += s * 2) out.push(`<rect x="0" y="${f(y)}" width="${width}" height="${f(s)}" fill="${c}" opacity=".45"/>`);
      break;
    }
    case "breton": {
      const s = u * 0.34;
      let i = 0;
      for (let y = s; y < height; y += s * 2.6, i++) out.push(`<rect x="0" y="${f(y)}" width="${width}" height="${f(s)}" fill="${i % 5 === 4 && accents[0] ? accents[0] : ink}"/>`);
      break;
    }
    case "terrazzo": {
      const n = Math.round((width * height) / (u * u) * 7);
      for (let i = 0; i < n; i++) {
        const x = r() * width, y = r() * height, s = u * (0.05 + r() * 0.16), sides = 3 + Math.floor(r() * 4);
        const pts = Array.from({ length: sides }, (_, k) => {
          const a = (k / sides) * Math.PI * 2 + r() * 0.8;
          const d = s * (0.6 + r() * 0.6);
          return `${f(x + Math.cos(a) * d)},${f(y + Math.sin(a) * d)}`;
        }).join(" ");
        out.push(`<polygon points="${pts}" fill="${pick()}"/>`);
      }
      break;
    }
    case "waves": {
      const amp = u * 0.18, len = u * 1.2, gap = u * 0.42, sw = u * 0.13;
      let i = 0;
      for (let y = gap / 2; y < height + gap; y += gap, i++) {
        let d = `M${f(-len)} ${f(y)}`;
        for (let x = -len; x < width + len; x += len) d += ` q${f(len / 4)} ${f(-amp * 2)} ${f(len / 2)} 0 t${f(len / 2)} 0`;
        out.push(`<path d="${d}" fill="none" stroke="${all[i % all.length]}" stroke-width="${f(sw)}" stroke-linecap="round"/>`);
      }
      break;
    }
    case "checks": {
      const s = u * 0.75;
      for (let y = 0, j = 0; y < height; y += s, j++) for (let x = 0, i = 0; x < width; x += s, i++) {
        if ((i + j) % 2) out.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(s + 0.5)}" height="${f(s + 0.5)}" fill="${ink}"/>`);
      }
      break;
    }
    case "sunburst": {
      const cx = width / 2, cy = height / 2, R = Math.hypot(width, height), n = 36;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 0.5) / n) * Math.PI * 2;
        out.push(`<path d="M${f(cx)} ${f(cy)} L${f(cx + Math.cos(a0) * R)} ${f(cy + Math.sin(a0) * R)} L${f(cx + Math.cos(a1) * R)} ${f(cy + Math.sin(a1) * R)} z" fill="${all[i % all.length]}"/>`);
      }
      out.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(u * 0.9)}" fill="${ground}"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(u * 0.6)}" fill="${accents[0] ?? ink}"/>`);
      break;
    }
    case "rings": {
      const s = u * 1.4;
      for (let y = s / 2, j = 0; y < height + s; y += s, j++) for (let x = s / 2, i = 0; x < width + s; x += s, i++) {
        for (let k = 5; k > 0; k--) out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f((s / 2) * (k / 5))}" fill="${k % 2 ? all[(i + j) % all.length] : ground}"/>`);
      }
      break;
    }
    case "scallop": {
      const s = u * 0.8;
      for (let y = -s, j = 0; y < height + s; y += s / 2, j++) for (let x = j % 2 ? 0 : s / 2; x < width + s; x += s) {
        out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(s / 2)}" fill="${all[j % all.length]}" stroke="${ground}" stroke-width="${f(s * 0.06)}"/>`);
      }
      break;
    }
    case "arches":
    default: {
      const s = u * 1.6;
      for (let y = s, j = 0; y < height + s; y += s * 0.75, j++) for (let x = j % 2 ? s / 2 : 0; x < width + s; x += s) {
        for (let k = 4; k > 0; k--) {
          const rad = (s / 2) * (k / 4);
          out.push(`<path d="M${f(x - rad)} ${f(y)} a${f(rad)} ${f(rad)} 0 0 1 ${f(rad * 2)} 0 z" fill="${k === 1 ? ground : all[(k + j) % all.length]}"/>`);
        }
      }
      break;
    }
  }

  const body = `<rect width="${width}" height="${height}" fill="${ground}"/>${out.join("")}`;
  if (!badge) return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
  const radius = Math.min(width, height) * 0.46;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><clipPath id="badge"><circle cx="${f(width / 2)}" cy="${f(height / 2)}" r="${f(radius)}"/></clipPath></defs><g clip-path="url(#badge)">${body}</g><circle cx="${f(width / 2)}" cy="${f(height / 2)}" r="${f(radius)}" fill="none" stroke="${ink}" stroke-width="${f(radius * 0.04)}"/></svg>`;
}
