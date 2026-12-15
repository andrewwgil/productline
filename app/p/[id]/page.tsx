import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { productCard, shopInfo } from "@/lib/printify";
import { Gallery } from "./gallery";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

async function load(id: string) {
  if (!/^[\w-]{6,64}$/.test(id)) return null;
  return productCard(id).catch(() => null);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await load((await params).id);
  if (!product) return { title: "Product · Product Line" };
  return {
    title: `${product.title} · Product Line`,
    description: product.intro?.slice(0, 160),
    openGraph: product.imageUrl.startsWith("http") ? { images: [product.imageUrl] } : undefined,
  };
}

const money = (price: { amount: number; currency: string } | null) =>
  price ? new Intl.NumberFormat("en-US", { style: "currency", currency: price.currency || "USD", maximumFractionDigits: price.amount % 1 ? 2 : 0 }).format(price.amount) : null;

/** The public page for one product: the listing a custom (API) Printify shop publishes to. */
export default async function ProductListing({ params }: Props) {
  const { id } = await params;
  const product = await load(id);
  if (!product) notFound();
  const shop = await shopInfo();
  const price = money(product.price);
  const images = [...new Set([...product.images, product.patternImageUrl ?? ""].filter(Boolean))];
  const external = product.storeUrl && !product.storeUrl.includes(`/p/${product.productId}`) ? product.storeUrl : null;

  return (
    <main className="min-h-dvh bg-paper text-ink">
      <div className="mx-auto max-w-6xl px-6 pb-24">
        <header className="flex h-20 items-center justify-between">
          <Link href="/" className="font-serif text-[1.4rem] tracking-[-0.03em]">Product Line</Link>
          <Link href="/shared" className="font-serif text-[17px] italic tracking-[-0.01em] text-subtle hover:text-ink">My Shop</Link>
        </header>

        <div className="grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
          <Gallery images={images} alt={product.title} print={product.patternImageUrl ?? null} />

          <section>
            {product.itemName && <p className="font-serif text-sm uppercase tracking-[0.08em] text-muted">{product.itemName}</p>}
            <h1 className="mt-2 font-serif text-[clamp(2.25rem,4vw,3.5rem)] font-normal leading-[1.02] tracking-[-0.04em]">{product.title}</h1>
            {price && <p className="mt-6 font-serif text-[40px] leading-none tracking-[-0.03em]">{price}</p>}

            {product.intro && (
              <div className="mt-6 space-y-3 font-serif text-[17px] leading-relaxed text-subtle">
                {product.intro.split(/\n{2,}/).map((para) => <p key={para}>{para}</p>)}
              </div>
            )}

            {product.specs && product.specs.length > 0 && (
              <dl className="mt-6 space-y-3 border-y border-line py-5 font-serif text-[17px]">
                {product.specs.map((spec) => (
                  <div key={spec.label} className="flex items-baseline justify-between gap-6">
                    <dt className="tracking-[-0.01em]">{spec.label}</dt>
                    <dd className="text-right text-muted">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="mt-6">
              {external ? (
                <a href={external} target="_blank" rel="noopener noreferrer" className="flex h-14 w-full items-center justify-center rounded-full bg-pill font-serif text-[18px] tracking-[-0.01em] text-white hover:bg-pill-hover">
                  Buy on {shop.channelLabel}
                </a>
              ) : (
                <p className="flex h-14 w-full items-center justify-center rounded-full border border-dashed border-field px-6 text-center text-sm text-muted">
                  {product.storeUrl ? "Listed. Checkout opens when this shop connects a payment flow." : "Not published yet."}
                </p>
              )}
              {product.printifyUrl && (
                <a href={product.printifyUrl} target="_blank" rel="noopener noreferrer" className="mt-3 block text-center text-[13px] font-semibold tracking-[-0.01em] text-subtle hover:text-ink">
                  Open in Printify
                </a>
              )}
              <p className="mt-6 text-center text-[13px] leading-relaxed text-muted">
                Printed to order{product.maker ? ` by ${product.maker}` : ""} and shipped through Printify.
                {product.mock ? " This is the demo shop; nothing here is a real listing." : ""}
              </p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
