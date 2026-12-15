import { PrintifyError, createFromUpload, isPrintifyMock, readyCard, shopItem, shopItems, uploadDesign } from "@/lib/printify";
import { chooseItem, layoutFromPrompt } from "./choose";
import { bytesFromImageUrl, prepareShareImage, type PreparedShare } from "./image";
import { findPageUrl, resolveMainImage } from "./resolve";
import { listShares, loadShare, persistence, recentSurpriseIds, rememberShare, rememberSurprise, saveShare } from "./store";
import { pickSurprise, revealLine } from "./surprise";
import { money } from "./money";
import type { ShareRecord, ShareStep, ShareView } from "./types";

const inflight = new Map<string, Promise<ShareRecord | null>>();
const TERMINAL = new Set<ShareStep>(["ready", "failed"]);
const WORKING = new Set<ShareStep>(["uploading", "designing", "building"]);
const SHARE_ID = /^shr_[0-9a-f-]{36}$/;

export class ShareInputError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function isShareId(id: string) {
  return SHARE_ID.test(id);
}

export function present(record: ShareRecord): ShareView {
  const { store, notice } = persistence();
  return {
    shareId: record.id,
    step: record.step,
    prompt: record.prompt,
    surprise: Boolean(record.surprise),
    reveal: record.reveal ?? null,
    sourceUrl: record.sourceUrl ?? null,
    categoryId: record.categoryId,
    categoryName: record.categoryName,
    sourceThumb: record.sourceThumb,
    title: record.title ?? null,
    maker: record.maker ?? null,
    selectionLabel: record.selectionLabel ?? null,
    productId: record.productId ?? null,
    imageUrl: record.productImage ?? null,
    price: record.price ? { amount: record.price.amount, currency: record.price.currency } : null,
    productUrl: record.step === "ready" ? (record.productUrl ?? null) : null,
    printifyUrl: record.step === "ready" ? (record.printifyUrl ?? null) : null,
    error: record.error ?? null,
    warning: record.warning ?? null,
    visited: record.visited,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    store,
    notice,
  };
}

export async function recentShares() {
  return (await listShares()).map(present);
}

function blank(input: {
  prompt: string;
  surprise: boolean;
  categoryId: string | null;
  sourceUrl?: string;
  allowHost?: string;
  imageBase64?: string;
  sourceThumb?: string;
  width?: number;
  height?: number;
  palette?: string[];
  mood?: string;
}): ShareRecord {
  const now = new Date().toISOString();
  return {
    id: `shr_${crypto.randomUUID()}`,
    createdAt: now,
    updatedAt: now,
    step: "uploading",
    visited: ["uploading"],
    prompt: input.prompt,
    surprise: input.surprise,
    categoryId: input.categoryId,
    categoryName: null,
    sourceUrl: input.sourceUrl,
    allowHost: input.allowHost,
    sourceThumb: input.sourceThumb ?? "",
    imageBase64: input.imageBase64,
    width: input.width,
    height: input.height,
    palette: input.palette,
    mood: input.mood,
    retries: 0,
  };
}

export async function createShare(input: {
  bytes?: Buffer | null;
  sourceUrl?: string | null;
  prompt?: string;
  categoryId?: string | null;
  allowHost?: string | null;
}) {
  const prompt = (input.prompt ?? "").trim().replace(/\s+/g, " ").slice(0, 700);
  const categoryId = input.categoryId?.trim() || null;
  const sourceUrl = input.sourceUrl?.trim() || undefined;
  if (!input.bytes?.length && !sourceUrl) throw new ShareInputError("Share an image, a screenshot, or a link.");
  let prepared: PreparedShare | null = null;
  if (input.bytes?.length) {
    try {
      prepared = await prepareShareImage(input.bytes);
    } catch (err) {
      throw new ShareInputError(err instanceof Error ? err.message : "Could not read that image.");
    }
  }
  const record = blank({
    prompt,
    surprise: !prompt && !categoryId,
    categoryId,
    sourceUrl,
    allowHost: input.allowHost || undefined,
    ...(prepared ?? {}),
  });
  await saveShare(record);
  await rememberShare(record.id);
  return record;
}

export async function createShareFromRequest(req: Request) {
  const type = req.headers.get("content-type") || "";
  const allowHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  let prompt = "";
  let categoryId: string | null = null;
  let sourceUrl: string | null = null;
  let bytes: Buffer | null = null;

  if (type.includes("application/json")) {
    const body = await req.json().catch(() => ({})) as {
      prompt?: unknown; categoryId?: unknown; imageUrl?: unknown; url?: unknown; text?: unknown;
    };
    prompt = typeof body.prompt === "string" ? body.prompt : "";
    categoryId = typeof body.categoryId === "string" ? body.categoryId : null;
    const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl : "";
    const page = findPageUrl(
      typeof body.url === "string" ? body.url : "",
      typeof body.text === "string" ? body.text : "",
      imageUrl,
    );
    if (imageUrl.startsWith("data:")) {
      try { bytes = await bytesFromImageUrl(imageUrl, allowHost); }
      catch (err) { throw new ShareInputError(err instanceof Error ? err.message : "Could not read that image."); }
    } else {
      sourceUrl = page;
    }
  } else {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new ShareInputError("Share an image or a link.");
    }
    prompt = String(form.get("prompt") ?? "");
    const given = form.get("categoryId");
    categoryId = typeof given === "string" && given ? given : null;
    const file = form.get("image") ?? form.get("file");
    if (file instanceof File && file.size > 0) {
      if (file.size > 12 * 1024 * 1024) throw new ShareInputError("That image is too large to upload.");
      bytes = Buffer.from(await file.arrayBuffer());
    }
    sourceUrl = findPageUrl(
      String(form.get("url") ?? ""),
      String(form.get("text") ?? ""),
      String(form.get("imageUrl") ?? ""),
    );
  }

  return createShare({
    bytes,
    sourceUrl: bytes?.length ? null : sourceUrl,
    prompt,
    categoryId,
    allowHost,
  });
}

/** Advance for about half a minute in the background. Later GETs resume the same share. */
export async function followShare(id: string, left = 8) {
  const record = await tick(id);
  if (!record || !WORKING.has(record.step) || left <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, isPrintifyMock() ? 500 : 2500));
  await followShare(id, left - 1);
}

/** One step of the pipeline. Safe to call again: each step records its result, and a lock skips overlapping runs. */
export function tick(id: string): Promise<ShareRecord | null> {
  const existing = inflight.get(id);
  if (existing) return existing;
  const run = advance(id).finally(() => inflight.delete(id));
  inflight.set(id, run);
  return run;
}

async function advance(id: string): Promise<ShareRecord | null> {
  const record = await loadShare(id);
  if (!record) return null;
  if (TERMINAL.has(record.step)) return refreshReady(record);
  if (record.lockUntil && record.lockUntil > Date.now()) return record;
  record.lockUntil = Date.now() + 45_000;
  await saveShare(record);
  try {
    if (record.step === "uploading") await uploadAndStart(record);
    if (record.step === "designing") await design(record);
    if (record.step === "building") await build(record);
    if (record.step !== "failed") record.warning = undefined;
  } catch (err) {
    const info = explain(err);
    if (info.retryable && (record.retries ?? 0) < 8) {
      record.retries = (record.retries ?? 0) + 1;
      record.warning = info.message;
    } else {
      move(record, "failed");
      record.error = info.message;
    }
  } finally {
    record.lockUntil = 0;
    record.updatedAt = new Date().toISOString();
    await saveShare(record);
  }
  return record;
}

async function ensureImage(record: ShareRecord) {
  if (record.imageBase64 || record.uploadId) return;
  if (!record.sourceUrl) throw new Error("The share has no image. Share it again.");
  const bytes = await resolveMainImage(record.sourceUrl, record.allowHost);
  const prepared = await prepareShareImage(bytes);
  record.imageBase64 = prepared.imageBase64;
  record.sourceThumb = prepared.sourceThumb;
  record.width = prepared.width;
  record.height = prepared.height;
  record.palette = prepared.palette;
  record.mood = prepared.mood;
  await saveShare(record);
}

/** Surprise pick, or the item the person named or asked for. */
async function ensureIntent(record: ShareRecord) {
  if (record.categoryName && record.layout) return;
  const items = await shopItems();
  const cue = { width: record.width ?? 0, height: record.height ?? 0, palette: record.palette ?? [], mood: record.mood ?? "" };
  const item = record.surprise && !record.categoryId
    ? pickSurprise(items, await recentSurpriseIds(), cue)
    : chooseItem(items, record.prompt, record.categoryId);
  if (record.surprise && !record.categoryId) await rememberSurprise(item.key);
  record.categoryId = item.key;
  record.categoryName = item.name;
  record.layout = layoutFromPrompt(record.prompt, item);
  await saveShare(record);
}

const titleCase = (value: string) => value.replace(/\b\w/g, (c) => c.toUpperCase());

/** "Red and Orange Square Pillow", from the share's colors. */
function shareTitle(record: ShareRecord) {
  const hues = (record.mood ?? "").split(",").map((part) => part.trim()).find((part) => / and |^(red|orange|yellow|green|teal|blue|purple|pink|brown)$/.test(part));
  return [hues ? titleCase(hues) : "", record.categoryName ?? "Product"].filter(Boolean).join(" ");
}

/** uploading: read the image, pick the item, compose the print file, and upload it to Printify. */
async function uploadAndStart(record: ShareRecord) {
  await ensureImage(record);
  await ensureIntent(record);
  if (!record.uploadId) {
    if (!record.imageBase64) throw new Error("The shared image is missing. Share it again.");
    const uploaded = await uploadDesign({
      itemKey: record.categoryId!,
      source: Buffer.from(record.imageBase64, "base64"),
      layout: record.layout,
      background: lightest(record.palette ?? []),
      title: shareTitle(record),
    });
    record.uploadId = uploaded.uploadId;
    record.designWidth = uploaded.width;
    record.designHeight = uploaded.height;
    record.imageBase64 = undefined;
  }
  move(record, "designing");
  record.retries = 0;
}

/** designing: create the product around the upload and price it from Printify's real costs. */
async function design(record: ShareRecord) {
  if (!record.uploadId) {
    move(record, "uploading");
    return;
  }
  if (!record.productId) {
    const product = await createFromUpload({
      itemKey: record.categoryId!,
      uploadId: record.uploadId,
      width: record.designWidth ?? 0,
      height: record.designHeight ?? 0,
      title: shareTitle(record),
      description: `<p>Printed from an image shared to Productline${record.sourceUrl ? ` from ${escapeHtml(hostOf(record.sourceUrl))}` : ""}.</p>`,
      tags: ["Productline", "Shared"],
    });
    record.productId = product.id;
  }
  move(record, "building");
  record.retries = 0;
}

/** building: wait for the mockups, then read the price and the images. */
async function build(record: ShareRecord) {
  if (!record.productId) {
    move(record, "designing");
    return;
  }
  const ready = await fillProduct(record);
  if (!ready) {
    record.retries = (record.retries ?? 0) + 1;
    if (record.retries < 10) return;
    record.warning = "Printify has not attached mockups yet. They will appear on the product page.";
  }
  move(record, "ready");
  record.retries = 0;
  record.error = undefined;
}

async function fillProduct(record: ShareRecord): Promise<boolean> {
  if (!record.productId) return false;
  const card = await readyCard(record.productId);
  if (!card) return false;
  record.productImage = card.imageUrl || record.productImage;
  record.price = card.price ? { amount: String(card.price.amount), currency: card.price.currency } : null;
  record.title = card.title;
  record.maker = card.maker;
  record.selectionLabel = card.specs?.find((spec) => /option/i.test(spec.label))?.value;
  record.productUrl = card.productUrl;
  record.printifyUrl = card.printifyUrl;
  record.imageFetchedAt = new Date().toISOString();
  if (record.surprise && record.categoryId) {
    const item = await shopItem(record.categoryId).catch(() => null);
    if (item) record.reveal = revealLine(item, money(record.price));
  }
  return true;
}

/** Printify mockups are generated lazily; re-read a ready product now and then. */
async function refreshReady(record: ShareRecord) {
  if (record.step !== "ready" || !record.productId || isPrintifyMock()) return record;
  const fetched = Date.parse(record.imageFetchedAt || record.updatedAt);
  if (Date.now() - fetched < 10 * 60_000) return record;
  try {
    await fillProduct(record);
    record.updatedAt = new Date().toISOString();
    await saveShare(record);
  } catch { /* keep the previous image */ }
  return record;
}

function lightest(palette: string[]) {
  const lum = (hex: string) => { const n = Number.parseInt(hex.slice(1), 16); return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114; };
  const valid = palette.filter((hex) => /^#[0-9a-f]{6}$/i.test(hex));
  return valid.sort((a, b) => lum(b) - lum(a))[0] ?? "#f4efe6";
}

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "a link"; }
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function move(record: ShareRecord, step: ShareStep) {
  record.step = step;
  if (!record.visited.includes(step)) record.visited.push(step);
}

function explain(err: unknown): { message: string; retryable: boolean } {
  if (err instanceof PrintifyError) {
    const retryable = err.status === 409 || err.status === 429 || err.status >= 500;
    return { message: err.message, retryable };
  }
  if (err instanceof ShareInputError) return { message: err.message, retryable: false };
  const message = err instanceof Error ? err.message : String(err);
  return { message, retryable: /timed out|fetch failed|network|ECONN|ETIMEDOUT|429|503|502/i.test(message) };
}
