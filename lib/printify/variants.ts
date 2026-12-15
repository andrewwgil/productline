import type { ItemSpec } from "./config";
import type { PfCatalogVariant } from "./types";

// No runtime imports, so scripts/printify-live-test.mts can load this with Node's type stripping.

/** Preferred color first, then the sizes asked for in order, capped. Falls back to the first variants. */
export function pickVariants(spec: ItemSpec, variants: PfCatalogVariant[]): PfCatalogVariant[] {
  let pool = variants.filter((variant) => variant.placeholders?.length);
  const color = (v: PfCatalogVariant) => v.options?.color ?? "";
  if (spec.variants.colors?.length && pool.some((v) => color(v))) {
    const want = spec.variants.colors.map((pattern) => pool.find((v) => pattern.test(color(v)))).find(Boolean);
    const chosen = want ? color(want) : color(pool[0]);
    pool = pool.filter((v) => color(v) === chosen);
  }
  const label = (v: PfCatalogVariant) => [v.options?.size, v.options?.model, v.options?.device, v.title].filter(Boolean) as string[];
  const picked: PfCatalogVariant[] = [];
  for (const pattern of spec.variants.sizes ?? []) {
    const hit = pool.find((v) => !picked.includes(v) && label(v).some((text) => pattern.test(text.trim())));
    if (hit) picked.push(hit);
  }
  const out = picked.length ? picked : pool;
  return out.slice(0, spec.variants.max);
}
