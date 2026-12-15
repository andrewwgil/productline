"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import heroProducts from "@/public/hero/products.json";
import { MAX_PORTFOLIO_IMAGES } from "@/lib/limits";
import { shrinkImage } from "@/lib/shrink-image";
import type { LinePlan, PlanItem, Portfolio, ProductCard } from "@/lib/types";

type Stage = "start" | "pick" | "reading" | "line";
type Plan = LinePlan & { notice?: string };
type Slot = { item: PlanItem; state: "starting" | "making" | "ready" | "failed"; startedAt: number; product?: ProductCard; error?: string };
type Shop = { title: string; salesChannel: string; channelLabel: string; canPublish: boolean; custom: boolean; mock: boolean; ready: boolean; problem: string | null };

const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|heic)$/i;
const ZIP_FILE = /\.zip$/i;
const SAVE_KEY = "productline:line";
type Saved = { plan: Plan; slots: Slot[]; images: string[] };

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error ?? r.statusText);
  return d;
}

/** The Printify shop behind this server: its sales channel decides what Publish does. */
function useShop() {
  const [shop, setShop] = useState<Shop | null>(null);
  useEffect(() => {
    fetch("/api/shop", { cache: "no-store" }).then((r) => r.json()).then((d) => setShop(d.shop ?? null)).catch(() => setShop(null));
  }, []);
  return shop;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const money = (price: ProductCard["price"]) => price ? new Intl.NumberFormat("en-US", { style: "currency", currency: price.currency || "USD", maximumFractionDigits: price.amount % 1 ? 2 : 0 }).format(price.amount) : null;
const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export default function Home() {
  const [stage, setStage] = useState<Stage>("start");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState("");
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [fromUpload, setFromUpload] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [detail, setDetail] = useState<string | null>(null);
  const shop = useShop();
  const chosen = useMemo(() => (portfolio ? selected.map((i) => portfolio.images[i]).filter(Boolean) : []), [portfolio, selected]);
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;

  function reset() {
    setStage("start"); setBusy(""); setErr(""); setNotice(""); setPortfolio(null); setSelected([]); setPlan(null); setSlots([]);
    try { sessionStorage.removeItem(SAVE_KEY); } catch { /* storage blocked */ }
  }

  // A line survives a reload. Products still being made when the page closed can be tried again.
  useEffect(() => {
    let saved: Saved | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(SAVE_KEY) ?? "null"); } catch { /* storage blocked or corrupt */ }
    if (!saved?.plan || !Array.isArray(saved.slots)) return;
    const { plan: savedPlan, images, slots: savedSlots } = saved;
    setPortfolio({ url: "", title: "", description: "", text: "", images });
    setSelected(images.map((_, i) => i));
    setPlan(savedPlan);
    setSlots(savedSlots.map((s) => s.state === "starting" || s.state === "making" ? { ...s, state: "failed", error: "The page closed before Printify finished. Try again." } : s));
    setStage("line");
  }, []);

  useEffect(() => {
    if (stage !== "line" || !plan) return;
    const saved: Saved = { plan, slots, images: chosen };
    try { sessionStorage.setItem(SAVE_KEY, JSON.stringify(saved)); } catch { /* storage full or blocked */ }
  }, [stage, plan, slots, chosen]);

  async function fromUrl() {
    if (!url.trim() || busy) return;
    setErr(""); setNotice(""); setBusy("Reading the page and pulling the artwork");
    try {
      const p = await post<Portfolio>("/api/scrape", { url });
      setPortfolio(p);
      setFromUpload(false);
      setSelected(p.images.slice(0, MAX_PORTFOLIO_IMAGES).map((_, i) => i));
      setStage("pick");
    } catch (e) { setErr(message(e)); }
    finally { setBusy(""); }
  }

  async function fromFiles(list: FileList | null) {
    const files = [...(list ?? [])];
    const zip = files.find((file) => ZIP_FILE.test(file.name) || file.type.includes("zip"));
    const images = files.filter((file) => file.type.startsWith("image/") || IMAGE_FILE.test(file.name));
    if (!zip && !images.length) { setErr("Choose images or a .zip"); return; }
    const picked = zip ? [zip] : images.slice(0, MAX_PORTFOLIO_IMAGES);
    setErr("");
    setNotice(!zip && images.length > MAX_PORTFOLIO_IMAGES ? `Using the first ${MAX_PORTFOLIO_IMAGES} of ${images.length} images.` : "");
    setBusy("Preparing your images");
    try {
      const body = new FormData();
      for (const file of picked) {
        const upload = zip ? file : await shrinkImage(file, file.name).catch(() => file);
        body.append("file", upload, upload.name);
      }
      const r = await fetch("/api/upload", { method: "POST", body });
      const p = await r.json();
      if (!r.ok || p.error) throw new Error(p.error ?? r.statusText);
      setPortfolio(p);
      setFromUpload(true);
      const all = (p as Portfolio).images.map((_, i) => i);
      setSelected(all);
      await read(p, all, true);
    } catch (e) { setErr(message(e)); setBusy(""); }
  }

  async function read(p: Portfolio, indexes: number[], upload: boolean) {
    const images = indexes.map((i) => p.images[i]).filter(Boolean);
    if (!images.length) return;
    setErr(""); setBusy(""); setStage("reading");
    try {
      const next = await post<Plan>("/api/direct", { ...p, images });
      setPlan(next);
      setSlots([]);
      setStage("line");
    } catch (e) {
      setErr(message(e));
      setStage(upload ? "start" : "pick");
    }
  }

  async function start(item: PlanItem, all: Plan) {
    const image = chosenRef.current[item.imageIndex] ?? chosenRef.current[0];
    setSlots((cur) => cur.map((s) => s.item.key === item.key ? { ...s, state: "making" } : s));
    try {
      const { product } = await post<{ product: ProductCard }>("/api/make", { item, image, brandName: all.taste.brandName });
      setSlots((cur) => cur.map((s) => s.item.key === item.key ? { ...s, state: "ready", product } : s));
    } catch (e) {
      setSlots((cur) => cur.map((s) => s.item.key === item.key ? { ...s, state: "failed", error: message(e) } : s));
    }
  }

  function build() {
    if (!plan) return;
    const now = Date.now();
    setSlots(plan.items.map((item) => ({ item, state: "starting", startedAt: now })));
    plan.items.forEach((item) => start(item, plan));
  }

  function retry(key: string) {
    const slot = slots.find((s) => s.item.key === key);
    if (!slot || !plan) return;
    setSlots((cur) => cur.map((s) => s.item.key === key ? { item: s.item, state: "starting", startedAt: Date.now() } : s));
    start(slot.item, plan);
  }

  useEffect(() => { window.scrollTo(0, 0); }, [stage, detail]);

  // A product page lives at #<item key>, so the browser back button returns to the line.
  useEffect(() => {
    const sync = () => setDetail(window.location.hash.slice(1) || null);
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  function openProduct(key: string) {
    window.history.pushState(null, "", `#${key}`);
    setDetail(key);
  }
  function closeProduct() {
    if (window.location.hash) window.history.back();
    else setDetail(null);
  }

  if (stage === "pick" && portfolio) return (
    <PickImages
      portfolio={portfolio}
      selected={selected}
      onToggle={(i) => setSelected((cur) => cur.includes(i) ? cur.filter((n) => n !== i) : cur.length < MAX_PORTFOLIO_IMAGES ? [...cur, i].sort((a, b) => a - b) : cur)}
      onRead={() => read(portfolio, selected, false)}
      onReset={reset}
      err={err}
    />
  );
  if (stage === "reading") return <Reading images={chosen} />;
  const open = stage === "line" && detail ? slots.find((s) => s.item.key === detail && s.state === "ready" && s.product) : undefined;
  if (open?.product && plan) return <ProductPage key={open.item.key} item={open.item} product={open.product} palette={plan.taste.palette} shop={shop} onBack={closeProduct} onChange={(next) => setSlots((cur) => cur.map((s) => s.item.key === open.item.key ? { ...s, product: next } : s))} />;
  if (stage === "line" && plan) return (
    <Studio
      plan={plan}
      slots={slots}
      images={chosen}
      shop={shop}
      onBuild={build}
      onRetry={retry}
      onBack={fromUpload || !portfolio?.url ? reset : () => setStage("pick")}
      backLabel={fromUpload || !portfolio?.url ? "Start over" : "Change images"}
      onReset={reset}
      onOpen={openProduct}
    />
  );

  return (
    <main className="relative min-h-[max(100dvh,700px)] overflow-hidden bg-paper text-ink md:min-h-[max(100dvh,860px)]">
      <HeroProducts />
      <div className="relative z-20 mx-auto flex flex-col items-center px-6 pb-16 pt-10 md:pt-14">
        <p className="font-serif text-[1.65rem] tracking-[-0.03em]">Product Line</p>
        <nav className="mt-3 flex items-center gap-4" aria-label="More">
          <Link href="/share" className="font-serif text-[17px] italic tracking-[-0.01em] text-subtle underline decoration-line underline-offset-[5px] hover:text-ink">Share to My Shop</Link>
          <Link href="/arcade" className="font-serif text-[17px] italic tracking-[-0.01em] text-subtle underline decoration-line underline-offset-[5px] hover:text-ink">Prize Wheel</Link>
        </nav>
        <h1 className="mt-[9vh] max-w-5xl text-center font-serif text-[clamp(2.75rem,6.4vw,6rem)] font-normal leading-[0.96] tracking-[-0.045em]">
          <span className="sr-only">Use your portfolio, taste, or inspiration. Find your product line.</span>
          <span aria-hidden="true">Use your <span className="whitespace-nowrap"><RotatingWord words={["portfolio", "taste", "inspiration"]} />.</span><br />Find your product line.</span>
        </h1>
        <form onSubmit={(e) => { e.preventDefault(); fromUrl(); }} className="mt-10 w-full max-w-lg">
          <label className="relative block">
            <span className="sr-only">Portfolio URL</span>
            <LinkIcon />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Paste a URL to your portfolio"
              aria-label="Portfolio URL"
              inputMode="url"
              disabled={!!busy}
              className="h-14 w-full rounded-[32px] border border-field bg-white pl-12 pr-5 text-base text-[#242934] shadow-[0_3px_10px_#18232a02] outline-none transition placeholder:text-hint focus:border-focus focus:ring-[3px] focus:ring-green/5 disabled:opacity-60"
            />
          </label>
        </form>
        <DropZone disabled={!!busy} onFiles={fromFiles} />
        {busy && <p className="mt-6 flex items-center gap-2 text-sm text-muted" aria-live="polite"><Dots />{busy}</p>}
        {notice && !err && <p className="mt-3 text-sm text-muted">{notice}</p>}
        {err && <p className="mt-4 max-w-lg text-center text-[13px] leading-snug text-ink" role="alert">{err}</p>}
      </div>
    </main>
  );
}

/** Cycles the last word of the headline. Holds the first word when reduced motion is on. */
function RotatingWord({ words }: { words: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((n) => (n + 1) % words.length), 2600);
    return () => clearInterval(t);
  }, [words.length]);
  return <span key={words[i]} className="rotating-word inline-block">{words[i]}</span>;
}

function DropZone({ disabled, onFiles }: { disabled: boolean; onFiles: (files: FileList | null) => void }) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) onFiles(e.dataTransfer.files); }}
      className={`mt-4 flex w-full max-w-lg cursor-pointer flex-col items-center rounded-[18px] border-[1.5px] border-dashed px-6 py-7 text-center transition ${over ? "border-focus bg-[#f5f7f4]" : "border-field bg-white/70 hover:border-[#c9cdc8] hover:bg-white"} ${disabled ? "pointer-events-none opacity-60" : ""}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6 text-[#454e5f]">
        <path fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
      </svg>
      <span className="mt-3 text-[15px] font-semibold tracking-[-0.01em] text-[#242934]">Drop images here or click to upload</span>
      <span className="mt-1 text-[13px] text-hint">Add up to {MAX_PORTFOLIO_IMAGES} images</span>
      <input
        type="file"
        multiple
        accept="image/*,.zip,application/zip"
        disabled={disabled}
        className="sr-only"
        aria-label={`Upload up to ${MAX_PORTFOLIO_IMAGES} images`}
        onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }}
      />
    </label>
  );
}

function Dots() {
  return (
    <span className="flex gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => <i key={i} className="kai-dot block h-[5px] w-[5px] rounded-full bg-[#6d747c]" style={{ animationDelay: `${i * 0.16}s` }} />)}
    </span>
  );
}

function Header({ right }: { right?: React.ReactNode }) {
  return (
    <header className="mx-auto flex h-20 max-w-5xl items-center justify-between px-6">
      <span className="font-serif text-[1.4rem] tracking-[-0.03em]">Product Line</span>
      {right}
    </header>
  );
}

function TextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className="px-0.5 py-2 text-sm font-semibold tracking-[-0.01em] text-subtle hover:text-ink">{children}</button>;
}

function PickImages({ portfolio, selected, onToggle, onRead, onReset, err }: {
  portfolio: Portfolio; selected: number[]; onToggle: (i: number) => void; onRead: () => void; onReset: () => void; err: string;
}) {
  const full = selected.length >= MAX_PORTFOLIO_IMAGES;
  let host = portfolio.url;
  try { host = new URL(portfolio.url).hostname.replace(/^www\./, ""); } catch { /* keep the raw url */ }
  return (
    <main className="min-h-dvh bg-paper text-ink">
      <Header right={<TextButton onClick={onReset}>Start over</TextButton>} />
      <div className="mx-auto max-w-5xl px-6 pb-32 pt-8">
        <p className="text-sm text-muted">{host}</p>
        <h1 className="mt-2 font-serif text-[clamp(2rem,4.3vw,3.25rem)] font-normal leading-[1.05] tracking-[-0.04em]">Pick the work that sounds like you.</h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
          Choose up to {MAX_PORTFOLIO_IMAGES}.
        </p>
        <ul className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {portfolio.images.map((src, i) => {
            const on = selected.includes(i);
            return (
              <li key={i}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`Image ${i + 1}${on ? ", selected" : ""}`}
                  onClick={() => onToggle(i)}
                  disabled={!on && full}
                  className={`group relative block aspect-square w-full overflow-hidden rounded-[14px] border bg-white transition ${on ? "border-ink" : "border-[#e6e5e1] opacity-60 hover:opacity-100"} disabled:cursor-not-allowed disabled:hover:opacity-60`}
                >
                  <img src={src} alt="" className="h-full w-full object-cover" />
                  <span className={`absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full text-xs font-semibold ${on ? "bg-ink text-white" : "border border-field bg-white/90 text-transparent"}`}>
                    {on ? selected.indexOf(i) + 1 : ""}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
          <p className="text-sm text-muted" aria-live="polite">{selected.length} of {MAX_PORTFOLIO_IMAGES} picked{err && <span className="ml-3 text-ink">{err}</span>}</p>
          <button type="button" onClick={onRead} disabled={!selected.length} className="h-10 rounded-full bg-pill px-[18px] text-sm font-semibold tracking-[-0.01em] text-white hover:bg-pill-hover disabled:bg-[#e4e4e1] disabled:text-[#8d8d89]">
            Read my taste
          </button>
        </div>
      </div>
    </main>
  );
}

function Reading({ images }: { images: string[] }) {
  const [line, setLine] = useState(0);
  const lines = ["Looking at the work", "Finding the palette", "Naming the motifs", "Matching the work to products", "Writing the copy"];
  useEffect(() => { const t = setInterval(() => setLine((n) => Math.min(n + 1, lines.length - 1)), 3500); return () => clearInterval(t); }, [lines.length]);
  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-6 text-ink">
      <div className="flex flex-col items-center text-center">
        <ul className="flex -space-x-6">
          {images.slice(0, 6).map((src, i) => (
            <li key={i} className="h-20 w-20 overflow-hidden rounded-[14px] border-2 border-paper bg-white shadow-[0_8px_24px_rgba(20,23,22,.12)]" style={{ rotate: `${(i - 2.5) * 4}deg` }}>
              <img src={src} alt="" className="h-full w-full object-cover" />
            </li>
          ))}
        </ul>
        <h1 className="mt-10 font-serif text-[clamp(2rem,4vw,3rem)] font-normal tracking-[-0.04em]">Reading your taste</h1>
        <p key={line} className="voice-line mt-3 flex items-center gap-2 text-[15px] text-muted" aria-live="polite"><Dots />{lines[line]}</p>
      </div>
    </main>
  );
}

/** One screen for the line: each column previews its blank product, then shows it being made, then the finished Printify product. */
function Studio({ plan, slots, images, shop, onBuild, onRetry, onBack, backLabel, onReset, onOpen }: {
  plan: Plan; slots: Slot[]; images: string[]; shop: Shop | null; onBuild: () => void; onRetry: (key: string) => void; onBack: () => void; backLabel: string; onReset: () => void; onOpen: (key: string) => void;
}) {
  const { taste } = plan;
  const [now, setNow] = useState(() => Date.now());
  const [fresh, setFresh] = useState<Record<string, ProductCard>>({});
  const [focused, setFocused] = useState<number | null>(null);
  const building = slots.length > 0;
  const pending = slots.filter((s) => s.state === "starting" || s.state === "making").length;
  const ready = slots.filter((s) => s.state === "ready").length;
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pending]);

  useEffect(() => {
    if (focused == null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFocused(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused]);

  // Printify renders mockups on first request. Re-fetch a card once if its image does not load.
  async function refresh(productId: string) {
    if (fresh[productId]) return;
    const { products } = await post<{ products: ProductCard[] }>("/api/art", { productIds: [productId] }).catch(() => ({ products: [] as ProductCard[] }));
    if (products[0]) setFresh((cur) => ({ ...cur, [productId]: products[0] }));
  }

  return (
    <main className="min-h-dvh bg-paper text-ink">
      <Header right={building ? <TextButton onClick={onReset}>New line</TextButton> : <TextButton onClick={onBack}>{backLabel}</TextButton>} />
      <section className="mx-auto max-w-6xl px-6 pt-8">
        <h1 className="font-serif text-[clamp(2.75rem,6vw,5rem)] font-normal leading-[0.96] tracking-[-0.045em]">{taste.brandName}</h1>
        {images.length > 0 && (
          <ul className="mt-6 flex gap-3 overflow-x-auto" aria-label="From the portfolio">
            {images.map((src, i) => (
              <li key={i} className="h-20 w-20 shrink-0 overflow-hidden rounded-[12px] border border-[#e6e5e1] bg-white">
                <button type="button" onClick={() => setFocused(i)} aria-label={`View portfolio image ${i + 1} larger`} className="block h-full w-full cursor-zoom-in">
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-10 max-w-2xl">
          {taste.brief && <p className="text-base leading-relaxed text-[#1c1f23]">{taste.brief}</p>}
          {plan.notice && <p className={`${taste.brief ? "mt-4 " : ""}rounded-[14px] border border-line bg-white px-4 py-3 text-sm text-muted`}>{plan.notice}</p>}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {taste.motifs.map((motif) => <span key={motif} className="rounded-full bg-chip px-3 py-1 text-xs text-chip-ink">{motif}</span>)}
        </div>

        <div className="mt-12 flex min-h-12 flex-wrap items-center justify-center gap-x-5 gap-y-3" aria-live="polite">
          {!building ? (
            <button type="button" onClick={onBuild} className="h-12 min-w-80 rounded-full bg-pill px-12 text-[15px] font-semibold tracking-[-0.01em] text-white hover:bg-pill-hover">Build the line</button>
          ) : pending ? (
            <p className="flex items-center gap-2 text-sm text-muted"><Dots />Printify is making {pending} of {slots.length} products</p>
          ) : (
            <p className="text-sm text-muted">{ready} of {slots.length} products ready{shop?.title ? ` in ${shop.title}` : ""}</p>
          )}
        </div>
        {shop?.mock && <p className="mt-2 text-center text-[12px] text-hint">Demo shop. Set PRINTIFY_API_TOKEN to make these in a real Printify shop.</p>}
      </section>

      <section className="mx-auto grid max-w-6xl gap-x-8 gap-y-12 px-6 py-10 sm:grid-cols-2 lg:grid-cols-4">
        {plan.items.map((item) => {
          const slot = slots.find((s) => s.item.key === item.key);
          const product = slot?.product ? fresh[slot.product.productId] ?? slot.product : undefined;
          const price = money(product?.price ?? null);
          const estimate = !product && item.estimate ? money({ amount: item.estimate, currency: "USD" }) : null;
          const working = slot?.state === "starting" || slot?.state === "making";
          const art = images[item.imageIndex];
          return (
            <article key={item.key} className="flex flex-col">
              <div className="relative aspect-square overflow-hidden rounded-[18px] border border-[#e6e5e1] bg-white">
                {item.previewUrl ? (
                  <img src={item.previewUrl} alt={`A blank ${item.itemName.toLowerCase()}`} className={`absolute inset-0 h-full w-full object-cover transition duration-700 ${working ? "scale-105 blur-[6px]" : ""}`} />
                ) : art && (
                  <img src={art} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-xl" />
                )}

                {!product && !working && slot?.state !== "failed" && (
                  <Inspiration art={art} background={item.background} layout={item.layout} />
                )}

                {working && slot && (
                  <div className="making-veil explore-in absolute inset-0 grid place-items-center">
                    <div className="text-center">
                      <Dots />
                      <p className="mt-3 text-[13px] font-semibold tracking-[-0.01em]">{now - slot.startedAt < 4000 ? "Laying out the print" : "Printify is making the mockups"}</p>
                      <p className="mt-1 text-xs tabular-nums text-muted">{clock(now - slot.startedAt)}</p>
                    </div>
                  </div>
                )}

                {slot?.state === "failed" && (
                  <div className="absolute inset-0 grid place-items-center bg-white/90 p-6 text-center">
                    <div>
                      <p className="text-sm text-ink">Printify couldn&apos;t make this one.</p>
                      <p className="mt-1 line-clamp-4 text-xs text-muted">{slot.error}</p>
                      <button type="button" onClick={() => onRetry(item.key)} className="mt-4 h-9 rounded-full bg-pill px-4 text-[13px] font-semibold text-white hover:bg-pill-hover">Try again</button>
                    </div>
                  </div>
                )}

                {product?.imageUrl && (
                  <button type="button" onClick={() => onOpen(item.key)} aria-label={`View ${item.name}`} className="group absolute inset-0">
                    <img src={product.imageUrl} alt={item.name} onError={() => refresh(product.productId)} className="explore-in h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                  </button>
                )}
              </div>
              <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-muted">{item.itemName}</p>
              <div className="mt-1 flex items-baseline justify-between gap-3">
                <h3 className="font-serif text-[22px] font-normal leading-tight tracking-[-0.03em]">
                  {product ? <button type="button" onClick={() => onOpen(item.key)} className="text-left hover:underline hover:decoration-line hover:underline-offset-4">{item.name}</button> : item.name}
                </h3>
                {price ? <span className="text-[15px] text-[#252b37]">{price}</span> : estimate && <span className="text-[13px] text-hint" title="Estimate until Printify reports the real cost">~{estimate}</span>}
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-subtle">{item.copy}</p>
              {product?.maker && <p className="mt-1 text-xs text-muted">Printed to order by {product.maker}</p>}
              {!building && (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer font-semibold text-subtle hover:text-ink">Design</summary>
                  <p className="mt-2 leading-relaxed text-muted">{item.design}</p>
                </details>
              )}
              {product && (
                <PublishControl
                  product={product}
                  shop={shop}
                  compact
                  onChange={(next) => setFresh((cur) => ({ ...cur, [next.productId]: next }))}
                />
              )}
            </article>
          );
        })}
      </section>

      {focused != null && images[focused] && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[#141716]/55 p-6 backdrop-blur-[2px]" onClick={() => setFocused(null)}>
          <img
            src={images[focused]}
            alt={`Portfolio image ${focused + 1}`}
            className="explore-in max-h-[85vh] max-w-[min(92vw,960px)] rounded-[18px] bg-white object-contain shadow-[0_24px_80px_rgba(20,23,22,.28)]"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

    </main>
  );
}

const LAYOUT_LABEL: Record<PlanItem["layout"], string> = { placed: "Placed", tiled: "Pattern", "full-bleed": "Full bleed" };

/** The work going on this product, tilted in the corner of its blank photo, with its layout. */
function Inspiration({ art, background, layout }: { art?: string; background: string; layout: PlanItem["layout"] }) {
  return (
    <div className="absolute bottom-3 left-3 flex items-end gap-2">
      <div className="h-14 w-14 overflow-hidden rounded-[10px] border-2 border-white shadow-[0_6px_16px_rgba(20,23,22,.18)]" style={{ background, rotate: "-5deg" }}>
        {art && <img src={art} alt="" className={`h-full w-full ${layout === "placed" ? "object-contain p-1.5" : "object-cover"}`} />}
      </div>
      <span className="mb-0.5 whitespace-nowrap rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold tracking-[-0.01em] text-subtle shadow-[0_1px_4px_rgba(20,23,22,.12)] backdrop-blur">
        Your work · {LAYOUT_LABEL[layout]}
      </span>
    </div>
  );
}

/**
 * Publish to the Printify shop's sales channel, or open the listing once it exists.
 * Shopify, Etsy and friends list it themselves, so the store link arrives a little later.
 */
function PublishControl({ product, shop, compact, onChange }: { product: ProductCard; shop: Shop | null; compact?: boolean; onChange: (next: ProductCard) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [waiting, setWaiting] = useState(product.publishing);
  const productRef = useRef(product);
  productRef.current = product;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    if (!waiting || product.storeUrl) return;
    let tries = 0;
    const t = setInterval(async () => {
      tries += 1;
      const { products } = await post<{ products: ProductCard[] }>("/api/art", { productIds: [productRef.current.productId] }).catch(() => ({ products: [] as ProductCard[] }));
      if (products[0]) changeRef.current(products[0]);
      if (products[0]?.storeUrl || tries > 24) { setWaiting(false); clearInterval(t); }
    }, 5000);
    return () => clearInterval(t);
  }, [waiting, product.storeUrl]);

  async function publish() {
    setBusy(true); setErr("");
    try {
      const r = await post<{ status: "published" | "publishing"; url: string | null }>("/api/publish", { productId: product.productId });
      if (r.url) onChange({ ...product, storeUrl: r.url, publishing: false });
      else { onChange({ ...product, publishing: true }); setWaiting(true); }
    } catch (e) { setErr(message(e)); }
    finally { setBusy(false); }
  }

  const height = compact ? "h-10 text-sm font-semibold tracking-[-0.01em]" : "h-14 font-serif text-[18px] tracking-[-0.01em]";
  const channel = shop && !shop.custom ? shop.channelLabel : "";
  return (
    <div className={compact ? "mt-4" : ""}>
      {product.storeUrl ? (
        <a href={product.storeUrl} target={product.storeUrl.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer" className={`flex w-full items-center justify-center rounded-full bg-pill text-white hover:bg-pill-hover ${height}`}>
          {channel ? `View on ${channel}` : "View the listing"}
        </a>
      ) : waiting || product.publishing ? (
        <p className={`flex w-full items-center justify-center gap-2 rounded-full border border-field text-muted ${height}`}><Dots />Publishing{channel ? ` to ${channel}` : ""}</p>
      ) : shop && !shop.canPublish ? (
        <p className={`flex w-full items-center justify-center rounded-full border border-dashed border-field px-4 text-center text-muted ${compact ? "h-10 text-[12px]" : "h-14 text-sm"}`}>Connect a sales channel in Printify to sell</p>
      ) : (
        <button type="button" onClick={publish} disabled={busy || !shop} className={`w-full rounded-full bg-pill text-white hover:bg-pill-hover disabled:opacity-50 ${height}`}>
          {busy ? "Publishing" : channel ? `Publish to ${channel}` : "Publish"}
        </button>
      )}
      {err && <p className="mt-2 text-center text-[12px] leading-snug text-ink" role="alert">{err}</p>}
      {compact && product.printifyUrl && (
        <a href={product.printifyUrl} target="_blank" rel="noopener noreferrer" className="mt-2 block text-center text-[13px] font-semibold tracking-[-0.01em] text-subtle hover:text-ink">Open in Printify</a>
      )}
    </div>
  );
}

const PRINTIFY_HELP = "https://help.printify.com";

function Section({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group border-b border-line py-5">
      <summary className="flex cursor-pointer list-none items-center justify-between font-serif text-[19px] tracking-[-0.02em] [&::-webkit-details-marker]:hidden">
        {title}
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 text-subtle transition group-open:rotate-180"><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div className="mt-3 font-serif text-[16px] leading-relaxed text-muted">{children}</div>
    </details>
  );
}

/** A finished product, large, with Printify's mockups, specs, pricing and the publish step. */
function ProductPage({ item, product: initial, palette, shop, onBack, onChange }: {
  item: PlanItem; product: ProductCard; palette: { name: string; hex: string }[]; shop: Shop | null; onBack: () => void; onChange: (next: ProductCard) => void;
}) {
  const [product, setProduct] = useState(initial);
  const [refreshed, setRefreshed] = useState(false);
  const [active, setActive] = useState(0);
  const images = [...new Set([product.imageUrl, ...product.images, product.patternImageUrl ?? ""].filter(Boolean))];
  const price = money(product.price);
  const margin = product.price && product.cost ? money({ amount: product.price.amount - product.cost.amount, currency: product.price.currency }) : null;
  const specs = product.specs ?? [];
  const update = (next: ProductCard) => { setProduct(next); onChange(next); };

  // Printify renders mockups on first request. Re-fetch the card once if an image does not load.
  async function refresh() {
    if (refreshed) return;
    setRefreshed(true);
    const { products } = await post<{ products: ProductCard[] }>("/api/art", { productIds: [product.productId] }).catch(() => ({ products: [] as ProductCard[] }));
    if (products[0]) update(products[0]);
  }

  return (
    <main className="min-h-dvh bg-paper text-ink">
      <div className="mx-auto max-w-6xl px-6 pb-24">
        <nav className="flex h-20 items-center">
          <button type="button" onClick={onBack} className="flex items-center gap-2 font-serif text-[17px] tracking-[-0.01em] text-subtle hover:text-ink">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4"><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M19 12H5m6-6-6 6 6 6" /></svg>
            Back to product line
          </button>
        </nav>

        <div className="grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
          <section aria-label="Product images">
            <div className="aspect-square overflow-hidden rounded-[18px] border border-[#e6e5e1] bg-white">
              <img key={images[active]} src={images[active]} alt={item.name} onError={refresh} className={`explore-in h-full w-full ${images[active] === product.patternImageUrl ? "object-contain" : "object-cover"}`} />
            </div>
            {images.length > 1 && (
              <ul className="mt-4 grid grid-cols-5 gap-3">
                {images.map((src, i) => (
                  <li key={src}>
                    <button
                      type="button"
                      onClick={() => setActive(i)}
                      aria-label={`Image ${i + 1}${src === product.patternImageUrl ? ", the print file" : ""}`}
                      aria-pressed={i === active}
                      className={`block aspect-square w-full overflow-hidden rounded-[12px] border-2 bg-white transition ${i === active ? "border-ink" : "border-transparent opacity-80 hover:opacity-100"}`}
                    >
                      <img src={src} alt="" className="h-full w-full object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <p className="font-serif text-sm uppercase tracking-[0.08em] text-muted">{item.itemName}</p>
            <h1 className="mt-2 font-serif text-[clamp(2.25rem,4vw,3.5rem)] font-normal leading-[1.02] tracking-[-0.04em]">{item.name}</h1>
            <p className="mt-2 text-sm text-muted">{product.title}</p>
            <div className="mt-6 flex items-center justify-between gap-4">
              {price ? <p className="font-serif text-[40px] leading-none tracking-[-0.03em]">{price}</p> : <span />}
              {product.printifyUrl && (
                <a href={product.printifyUrl} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center gap-2 rounded-full border border-field bg-white px-5 font-serif text-[16px] tracking-[-0.01em] hover:border-[#a7b8b0] hover:bg-[#f5f7f4]">
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4"><path fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Zm9.5-13.5 4 4" /></svg>
                  Edit in Printify
                </a>
              )}
            </div>

            <dl className="mt-6 space-y-3 border-y border-line py-5 font-serif text-[17px]">
              {specs.map((spec) => (
                <div key={spec.label} className="flex items-baseline justify-between gap-6">
                  <dt className="tracking-[-0.01em]">{spec.label}</dt>
                  <dd className="text-right text-muted">{spec.value}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-6">
                <dt className="tracking-[-0.01em]">Color</dt>
                <dd className="flex items-center gap-2 text-right text-muted">
                  <span className="flex shrink-0 -space-x-1" aria-hidden="true">
                    {palette.slice(0, 4).map((c) => <span key={c.hex + c.name} className="h-4 w-4 rounded-full ring-2 ring-paper" style={{ background: c.hex }} />)}
                  </span>
                  {palette.slice(0, 3).map((c) => c.name).join(", ")}
                </dd>
              </div>
            </dl>

            <div className="py-6">
              <PublishControl product={product} shop={shop} onChange={update} />
              <p className="mt-3 text-center text-[13px] leading-relaxed text-muted">
                {product.storeUrl
                  ? "Listed. Orders through your store go to Printify, which prints and ships them."
                  : shop?.custom
                    ? "Publishing lists it on this site's product page. Taking payment needs a checkout; see the README."
                    : shop && !shop.canPublish
                      ? "This Printify shop has no sales channel yet."
                      : `Publishing sends it to ${shop?.channelLabel ?? "your store"}, which takes the orders.`}
              </p>
            </div>

            <div className="border-t border-line">
              <Section title="Product Details" open>
                <p>{item.copy}</p>
                <p className="mt-3">{item.design}</p>
                {product.maker && <p className="mt-3">Printed to order by {product.maker}.</p>}
              </Section>
              {product.price && product.cost && (
                <Section title="Pricing">
                  <p>Printify charges {money(product.cost)} to make the {product.specs?.find((s) => /option/i.test(s.label)) ? "smallest option" : "piece"}. It sells for {price}, so the shop keeps {margin} before shipping and fees.</p>
                  <p className="mt-3">The markup lives in <code className="text-[14px]">lib/printify/config.ts</code>.</p>
                </Section>
              )}
              <Section title="Shipping & Returns">
                <p>Made to order and shipped from {product.maker ?? "the print provider"} through Printify once an order comes in.</p>
                <p className="mt-3">
                  See the <a href={PRINTIFY_HELP} target="_blank" rel="noopener noreferrer" className="text-ink underline decoration-line underline-offset-4">Printify help center</a> for shipping times and the returns policy.
                </p>
              </Section>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

const HERO_SLOTS: { className: string; rot: string; delay: string; mobile?: boolean }[] = [
  { className: "left-[-2%] top-[52%] w-[min(17vw,250px)]", rot: "-8deg", delay: "0s" },
  { className: "left-[18%] bottom-[11%] w-[min(10vw,150px)]", rot: "-6deg", delay: "-2.2s", mobile: true },
  { className: "left-[38%] bottom-[2%] w-[min(11vw,165px)]", rot: "4deg", delay: "-0.7s", mobile: true },
  { className: "right-[20%] bottom-[13%] w-[min(9.5vw,140px)]", rot: "6deg", delay: "-1.8s" },
  { className: "left-[4%] bottom-[-5%] w-[min(15vw,220px)]", rot: "9deg", delay: "-1.4s", mobile: true },
  { className: "left-[56%] bottom-[-4%] w-[min(10vw,150px)]", rot: "-3deg", delay: "-2.8s", mobile: true },
  { className: "right-[-3%] top-[48%] w-[min(16vw,240px)]", rot: "10deg", delay: "-0.3s" },
  { className: "right-[5%] bottom-[-4%] w-[min(11vw,165px)]", rot: "-8deg", delay: "-3.1s", mobile: true },
];

function HeroProducts() {
  return (
    <ul className="pointer-events-none absolute inset-0" aria-label="Products from the prize wheel">
      {heroProducts.map((product, index) => {
        const slot = HERO_SLOTS[index % HERO_SLOTS.length];
        return (
          <li key={product.imageUrl} className="contents">
            <a
              href={product.href}
              data-mobile={slot.mobile ? "true" : undefined}
              aria-label={`${product.title}. Spin the prize wheel.`}
              className={`hero-item pointer-events-auto ${slot.className}`}
              style={{ ["--rot" as string]: slot.rot, ["--delay" as string]: slot.delay }}
            >
              <img src={product.imageUrl} alt={product.title} />
              <span className="hero-tip">{product.title}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#454e5f]">
      <path fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" d="M10 13a5 5 0 0 0 7.07 0l1.42-1.41a5 5 0 0 0-7.08-7.08L10.5 5.4" />
      <path fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" d="M14 11a5 5 0 0 0-7.07 0L5.5 12.42a5 5 0 0 0 7.08 7.08l.91-.91" />
    </svg>
  );
}
