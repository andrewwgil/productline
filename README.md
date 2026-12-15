# productline

Paste an artist's portfolio URL (or upload images, or share a post) and get a branded product line of real, priced, print-on-demand products, made in a [Printify](https://printify.com) shop from the artist's own work.

Printify prints artwork; it does not invent it. So the artist's images are the designs. Productline reads the taste (palette, motifs, voice), decides which image goes on which product and how it sits there (placed with a margin, tiled as a half-drop repeat, or full bleed), composes the print file with sharp, uploads it, creates the product, reprices it from Printify's real cost, and shows Printify's mockups.

`PRINTIFY_API_TOKEN` and `PRINTIFY_SHOP_ID` make it real. Without the token, an in-memory mock of Printify runs every flow end to end. `OPENAI_API_KEY` is optional: GPT is the creative director that names the line and picks the pairings; without it, a rules read does the same job more plainly.

## Flow
1. **Intake.** Paste a portfolio URL (`/api/scrape`) or upload up to 10 images or a `.zip` (`/api/upload`). Every image is fetched once, flattened, fit inside 1024px, and re-encoded as JPEG. Scraped pages drop icons, tiny images and near-duplicates, then offer up to 24 candidates.
2. **Pick.** For a scraped site, the artist keeps up to 10 images. Uploads skip this step.
3. **Read.** `/api/direct` sends the images and page text to GPT (`OPENAI_MODEL`, default `gpt-5.5`) with a strict JSON schema, plus the curated Printify items with their prices. It returns the brand, brief, an 8-color palette checked against the measured pixel palette, motifs, voice, and 4 products: which item, which image, which layout, which palette color as the ground, a name, and copy. Without the key (or if GPT fails) `lib/taste.ts` rules make the plan.
4. **One screen for the line.** Each column shows the blank item (the Printify catalog photo; a drawn blank in mock mode) with the chosen artwork and layout in the corner, and an estimated price.
5. **Build.** `/api/make` makes one product: compose the print file for the item's print area (`lib/printify/design.ts`), `POST /v1/uploads/images.json`, `POST /v1/shops/{shop}/products.json` with the blueprint, print provider, enabled variants and `print_areas`, then read each variant's real `cost` and `PUT` the price to cost + markup. The card shows Printify's mockups (`product.images[].src`) and the real price.
6. **Product page.** Mockups plus the flat print file, specs (blueprint, blank, print provider, options), palette, cost/price/margin, and **Publish** (below). The same product has a public page at `/p/<productId>`.

## Printify catalog and pricing

Everything that decides what is sold and for how much lives in **`lib/printify/config.ts`**: the curated items and the `MARKUP`.

| Item | Pinned blueprint / provider | Variants enabled | Est. cost | Retail |
| --- | --- | --- | --- | --- |
| Matte Poster | 282 Matte Vertical Posters / 99 | 3 sizes (12×18, 18×24, 24×36 class) | $7.00 | $12 |
| Ceramic Mug | 68 Mug 11oz / 1 | 11oz, 15oz | $4.80 | $9 |
| Cotton Tee | 12 Unisex Jersey Short Sleeve Tee (Bella+Canvas 3001) / 99 | White, S–2XL | $9.50 | $16 |
| All-Over Tote | 553 Tote Bag (AOP) / 10 | 16×16 or 18×18 | $13.00 | $21 |
| Square Pillow | 220 Spun Polyester Square Pillow / 10 | 18×18, 14/16, 20×20 | $15.00 | $24 |
| Tough Phone Case | 421 Tough Phone Cases / 23 | 6 current iPhone/Galaxy models | $10.50 | $17 |
| Kiss-Cut Sticker | 400 Kiss-Cut Stickers / 99 | 3×3, 4×4, 6×6 | $2.20 | $7 |

- **Pins are verified at runtime.** `lib/printify/catalog.ts` fetches the pinned blueprint and checks its title against the item's patterns. If the pin is gone or renamed it searches `/v1/catalog/blueprints.json` by title, then picks a print provider by preference, then picks variants by color and size. The resolution is cached for 12 hours. `npm run printify:test -- --catalog` prints what your account actually resolves, so you can update the pins.
- **Cost is real once a product exists.** Printify's catalog does not expose variant cost; it appears on a product's variants after creation. So each product is created at the estimate and immediately repriced per variant from its real cost. Observed costs are remembered (memory and `/tmp`) and seeded from existing shop products, so the line's estimates and the prize wheel's tiers converge on real numbers.
- **Markup:** `retail = max(cost × 1.6, cost + $4)`, rounded up to the whole dollar. Change `MARKUP` to change every price.

## Publish, and what you need to sell

The product page's **Publish** button calls `POST /v1/shops/{shop}/products/{id}/publish.json`. What happens next depends on the shop's `sales_channel` (`GET /v1/shops.json`):

- **Shopify, Etsy, WooCommerce, eBay, TikTok, …** The channel creates the listing and reports back; `product.external.handle` becomes the store URL and the button turns into **View on Shopify** (the page polls for it). Orders placed there flow to Printify automatically. **This is the path to actually sell**: connect a sales channel to the Printify shop in the Printify dashboard and use that shop's id as `PRINTIFY_SHOP_ID`.
- **Custom integration (API shop).** There is no storefront, so this site acts as one: after `publish.json` it calls `publishing_succeeded.json` with `external.handle = https://<this site>/p/<id>`. The product is "listed" on `/p/<id>`, but **taking money is not built**: you would add a checkout (e.g. Stripe), then create the order with `POST /v1/shops/{shop}/orders.json` (line items by `product_id` + `variant_id`, shipping address). Printify charges the shop's payment method for production and shipping.
- **Disconnected.** Products can be made but not published. The UI says so.

Each card and product page also links **Open in Printify** (`https://printify.com/app/editor/<id>`), where the seller can adjust placement before publishing.

## Run
```bash
cp .env.example .env.local        # PRINTIFY_API_TOKEN, PRINTIFY_SHOP_ID, optional OPENAI_API_KEY
npm install
npx playwright install chromium  # once, for JS-rendered portfolio sites
npm run dev                       # http://localhost:3000
npm run printify:test             # one live round trip (needs the token); see below
```

### Live test
`npm run printify:test` uses the app's own config, variant picker and design composer against the real API: lists shops, resolves the whole curated catalog, draws a sample design, uploads it, creates one poster, reprices it from real cost, waits for mockups and fetches one, then **deletes the product** so the shop stays clean. `--item mug` picks another item, `--keep` leaves the product, `--catalog` only resolves the catalog. A no-secrets summary goes to `.printify-test/last-run.json`.

## Layout
- `lib/printify/`: `client.ts` (REST v1, Bearer token, `User-Agent`, retries 429/5xx, never logs the token), `mock.ts` (same paths and shapes, in memory), `config.ts` (items + markup), `catalog.ts` (resolve, cache, observed costs), `variants.ts`, `design.ts` (placed / tiled / full-bleed print files, kept under Printify's 5 MB base64 limit), `products.ts` (upload → create → reprice → card, shop info, publish), `patterns.ts` (procedural patterns for the prize wheel), `mockup.ts` (drawn mockups for mock mode, blanks, and the hero).
- `lib/director.ts`, `lib/openai.ts`, `lib/taste.ts`: the GPT plan and the rules fallback.
- `lib/line.ts`: makes one planned product.
- `lib/prize/`: the prize wheel's catalog and build.
- `lib/scrape.ts`, `lib/scrape-browser.ts`, `lib/images.ts`, `lib/palette.ts`: intake, image normalization, pixel palette.
- `app/p/[id]`: the public product page. `app/api/blank/[key]`: drawn blanks. `app/api/shop`: shop status and priced catalog (no secrets).
- `RESEARCH.md`: Printify API notes.

The scraper blocks literal private and loopback hosts. It does not resolve DNS, so it is not a full SSRF guard for a public deployment.

**Print quality.** Intake normalizes images to 1024px. That is plenty for stickers, mugs and tiled patterns, and soft for a 24×36 poster. Printify may reject very low-resolution placements ("Image has low quality", code 8203). For large prints, upload high-resolution originals.

**Rights.** The shared or scraped image is printed as-is. Only publish work you made or have the rights to sell.

## Share to My Shop

Share something — a photo, a screenshot, an Instagram, X, or Pinterest post, or any page — and a priced product appears in your Printify shop. The share is accepted at once.

`/share` is the one action. `/shared` is **My Shop**, newest first, with the surprise on each card.

**Surprise.** With no prompt and no product chosen, the share is a surprise. After the image is in hand, an item is picked from the curated catalog, skipping the last three picks, weighted toward what suits the picture: wide frames lean to mugs and totes, square to pillows, stickers and totes, tall to posters and phone cases; vivid or dark palettes to stickers, phone cases and tees; muted palettes to pillows, posters and mugs. When it is ready the card says **Your surprise: a pillow, $24**.

**Steering.** A prompt that names a product ("a mug") picks it. "pattern" / "repeat" tiles the image, "edge to edge" / "full bleed" covers, "framed" / "gallery" places it with a margin.

**Links.** A post or page URL is stored and answered immediately. The server then reads `og:image` or `twitter:image`, and if neither is there, the largest `<img>`. A URL that is already an image is used as itself.

**Pipeline.** `POST /api/share` takes a multipart image, or JSON `{ url | imageUrl | text, prompt?, categoryId? }` (`categoryId` is an item key such as `pillow`). It returns a `shareId` immediately (`202`, step `uploading`). The work is a resumable state machine advanced by `GET /api/share/[id]`: `uploading` (read the image, pick the item, compose and upload the print file) → `designing` (create the product and price it from real cost) → `building` (wait for mockups) → `ready`, or `failed`. The server also keeps advancing for about half a minute after the POST.

`GET /api/categories` lists the curated items with prices. The Printify token stays on the server. Chrome extension origins are allowed by CORS. If `SHARE_TOKEN` is set, `/api/share` requires `X-Share-Token`. The system share sheet cannot send that header, so `/api/share-target` stays open.

Shares are stored in Vercel KV / Upstash when `KV_REST_API_URL` + `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) are set, otherwise as JSON in Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set, otherwise in memory (called out in the UI).

### Chrome extension

1. Open `chrome://extensions`, turn on **Developer mode**, **Load unpacked**, and choose `extension/`.
2. The default server is `https://productline.vercel.app`. Right-click the toolbar icon → **Customize…** → **Backend** to point it at `http://localhost:3000` or to set `X-Share-Token`. There is no Printify token in the extension.

**Save to My Shop** is on the context menu for an image, a page, and a link. The toolbar button saves the tab's main image, or a capture of the visible tab. The badge counts products still being made; a notification names the surprise and price when it is ready.

### Install the PWA

`/share` registers `public/sw.js` and ships `public/manifest.json` with a `share_target` (POST multipart, action `/api/share-target`). The installed name is **My Shop**.

- **Android (Chrome).** Open `/share`, install, then share a photo or post from another app and choose My Shop.
- **iOS (Safari).** Add to Home Screen. iOS does not deliver web share targets to installed PWAs, so paste the link or pick a photo in the app. A native Share Extension that POSTs to `/api/share` would close that gap; it is not in this repo.

Full demo script: [DEMO-SHARE.md](DEMO-SHARE.md).

## Prize wheel (`/arcade`)

A Three.js prize cabinet. Pick **Under $20** or **Under $50**, then spin three wheels: the **item** (curated Printify items whose retail, cost + markup, is under the tier), the **style** (12 procedural pattern styles: Bauhaus Blocks, Memphis Confetti, Terrazzo, Rainbow Arches, …), and the **color** (8 palettes). The server draws the pattern in that palette at the item's print-area size (`lib/printify/patterns.ts`; tees get a round badge instead of a full panel), uploads it, creates the product, and the cabinet reveals Printify's mockup and price with a link to the product page. Under $20 today: sticker, mug, poster, tee, phone case. Under $50: all seven.

## Env

```
PRINTIFY_API_TOKEN=    # unset = mock Printify, which still walks every flow
PRINTIFY_SHOP_ID=      # the shop products are created in
OPENAI_API_KEY=        # optional creative director
SHARE_TOKEN=           # optional; clients send it as X-Share-Token
KV_REST_API_URL=       # or UPSTASH_REDIS_REST_URL
KV_REST_API_TOKEN=     # or UPSTASH_REDIS_REST_TOKEN
BLOB_READ_WRITE_TOKEN= # used only when KV is unset
MOCK_JOB_DELAY_MS=400
```

The landing hero tiles are drawn by `npm run hero` from the wheel's styles. Swap them for real Printify mockups once the shop has products you like.
