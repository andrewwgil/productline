import { PrintifyError } from "./errors";
import { mockRequest } from "./mock";
import type { CreateProductBody, PfBlueprint, PfCatalogVariant, PfProduct, PfProvider, PfShop, PfUpload } from "./types";

const BASE = process.env.PRINTIFY_BASE_URL ?? "https://api.printify.com/v1";
/** Printify requires a User-Agent on every request. */
export const PRINTIFY_USER_AGENT = "Productline/1.0 (+printify)";

const token = () => process.env.PRINTIFY_API_TOKEN?.trim() ?? "";
/** Mock mode: no token. Every flow still runs, against lib/printify/mock.ts. */
export const isPrintifyMock = () => !token();
export const shopId = () => (isPrintifyMock() ? "mock-shop" : process.env.PRINTIFY_SHOP_ID?.trim() ?? "");

export { PrintifyError };

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Method = "GET" | "POST" | "PUT" | "DELETE";

/** One Printify REST call. 429 and 5xx are retried; anything else surfaces Printify's message. Never logs the token. */
export async function request<T>(method: Method, path: string, body?: unknown, attempts = 3): Promise<T> {
  if (isPrintifyMock()) return (await mockRequest(method, path, body)) as T;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token()}`,
        "User-Agent": PRINTIFY_USER_AGENT,
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json;charset=utf-8" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(55_000),
    });
    const text = await res.text();
    if (res.ok) return (text ? JSON.parse(text) : {}) as T;
    if (RETRYABLE.has(res.status) && attempt < attempts) {
      const retryAfter = Number(res.headers.get("retry-after"));
      await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 20) * 1000 : 1200 * attempt);
      continue;
    }
    throw new PrintifyError(res.status, errorCode(text), `Printify ${method} ${path.split("?")[0]} ${res.status}: ${errorMessage(text)}`);
  }
}

function errorCode(text: string) {
  try {
    const parsed = JSON.parse(text) as { code?: number | string; errors?: { code?: number | string } };
    return String(parsed.errors?.code ?? parsed.code ?? "");
  } catch {
    return "";
  }
}

function errorMessage(text: string) {
  try {
    const parsed = JSON.parse(text) as { message?: string; error?: string; title?: string; errors?: { reason?: string } | Record<string, unknown> };
    const reason = parsed.errors && typeof (parsed.errors as { reason?: unknown }).reason === "string" ? (parsed.errors as { reason: string }).reason : "";
    const detail = parsed.errors && !reason ? JSON.stringify(parsed.errors).slice(0, 300) : "";
    return [parsed.message || parsed.error || parsed.title, reason, detail].filter(Boolean).join(" ") || text.slice(0, 300);
  } catch {
    return text.slice(0, 300) || "no body";
  }
}

const shopPath = (rest: string) => {
  const id = shopId();
  if (!id) throw new PrintifyError(400, "NO_SHOP", "PRINTIFY_SHOP_ID is not set. GET /v1/shops.json lists the shops this token can use.");
  return `/shops/${encodeURIComponent(id)}${rest}`;
};

export const listShops = () => request<PfShop[]>("GET", "/shops.json");

export async function currentShop(): Promise<PfShop | null> {
  const shops = await listShops();
  return shops.find((shop) => String(shop.id) === shopId()) ?? null;
}

export const listBlueprints = () => request<PfBlueprint[]>("GET", "/catalog/blueprints.json");
export const getBlueprint = (id: number) => request<PfBlueprint>("GET", `/catalog/blueprints/${id}.json`);
export const listProviders = (blueprintId: number) => request<PfProvider[]>("GET", `/catalog/blueprints/${blueprintId}/print_providers.json`);
export const listVariants = (blueprintId: number, providerId: number) =>
  request<{ id: number; title: string; variants: PfCatalogVariant[] }>("GET", `/catalog/blueprints/${blueprintId}/print_providers/${providerId}/variants.json`);

/** Base64 upload. Keep it under 5 MB; Printify asks for URL uploads above that. */
export const uploadImage = (fileName: string, bytes: Buffer) =>
  request<PfUpload>("POST", "/uploads/images.json", { file_name: fileName, contents: bytes.toString("base64") });

export const createProduct = (body: CreateProductBody) => request<PfProduct>("POST", shopPath("/products.json"), body);
export const getProduct = (productId: string) => request<PfProduct>("GET", shopPath(`/products/${encodeURIComponent(productId)}.json`));
export const updateProduct = (productId: string, body: Partial<CreateProductBody>) =>
  request<PfProduct>("PUT", shopPath(`/products/${encodeURIComponent(productId)}.json`), body);
export const deleteProduct = (productId: string) => request<object>("DELETE", shopPath(`/products/${encodeURIComponent(productId)}.json`));
export const listProducts = (page = 1) =>
  request<{ data: PfProduct[]; current_page: number; last_page: number }>("GET", shopPath(`/products.json?limit=50&page=${page}`));

export const publishProduct = (productId: string) =>
  request<object>("POST", shopPath(`/products/${encodeURIComponent(productId)}/publish.json`), {
    title: true, description: true, images: true, variants: true, tags: true, keyFeatures: true, shipping_template: true,
  });
export const publishingSucceeded = (productId: string, external: { id: string; handle: string }) =>
  request<object>("POST", shopPath(`/products/${encodeURIComponent(productId)}/publishing_succeeded.json`), { external });
export const publishingFailed = (productId: string, reason: string) =>
  request<object>("POST", shopPath(`/products/${encodeURIComponent(productId)}/publishing_failed.json`), { reason });
