# productline: Printify API notes

Source: https://developers.printify.com/ (REST v1). Read Dec 2026.

## Basics
- Base `https://api.printify.com/v1`. `Authorization: Bearer <token>` and a **`User-Agent` on every request** (we send `Productline/1.0 (+printify)`). JSON bodies.
- Personal access tokens come from printify.com → My profile → Connections. They are shown once and expire after a year.
- Limits: 600 requests/minute per account; `/v1/catalog/*` shares 100/minute; `publish.json` is 200 per 30 minutes. Keep errors under 5% of requests. 429 → back off.
- Money is integer **cents** (`price`, `cost`).
- Errors look like `{"status":"error","code":8203,"message":"Validation failed.","errors":{"reason":"Image has low quality","code":8203}}`; print-area errors as `{"error": "...", "request_id": "..."}`; catalog 404 as `{"title","status"}`.

## Shops
- `GET /shops.json` → `[{id, title, sales_channel}]`. `sales_channel` is `shopify`, `etsy`, `woocommerce`, `ebay`, `tiktok`, `custom_integration`, … or `disconnected`.

## Catalog
- `GET /catalog/blueprints.json` → `[{id, title, description, brand, model, images[]}]` (images are blank product photos; we show them before a product is made).
- `GET /catalog/blueprints/{bp}/print_providers.json` → `[{id, title, decoration_methods, production_time}]`.
- `GET /catalog/blueprints/{bp}/print_providers/{pp}/variants.json` → `{id, title, variants: [{id, title, options: {color, size}, placeholders: [{position, width, height}]}]}`. In stock only by default (`show-out-of-stock=1` for all).
- **No cost in the catalog.** Variant cost appears on a product (`variants[].cost`) after creation. Shipping cost: `.../shipping.json` (`profiles[].first_item.cost`).

## Uploads
- `POST /uploads/images.json` with `{file_name, contents: <base64>}` or `{file_name, url}` → `{id, preview_url, width, height, size, mime_type}`. Base64 above 5 MB is discouraged (and will be dropped), so print files are kept under ~4.6 MB. PNG and JPEG.

## Products
- `POST /shops/{shop}/products.json` with `title`, `description` (HTML), `blueprint_id`, `print_provider_id`, `variants: [{id, price, is_enabled}]`, `print_areas: [{variant_ids, placeholders: [{position, images: [{id, x, y, scale, angle}]}]}]`, optional `tags`.
  - `x`, `y` are 0–1 with 0.5/0.5 the center. `scale: 1` fills the placeholder **width**. To cover the height too: `scale = max(1, (ph × iw) / (pw × ih))`; to fit inside: `min(1, …)`.
  - Images also accept `pattern: {spacing_x, spacing_y, angle, offset}` for Printify-side tiling; we tile with sharp instead, so the flat file is exactly what prints.
- Response: `id`, `variants[]` (`cost`, `price`, `is_enabled`, `is_default`), `images[]` (`src`, `variant_ids`, `position`, `is_default`) = the **mockups**, `print_areas`, `external` (after publishing), `is_locked`.
- `src` can be empty on create/update/list responses; single-product `GET` always carries it. We GET after create.
- `PUT /shops/{shop}/products/{id}.json` updates; when sending `variants`, send all of them. `DELETE` returns `{}` (409 while syncing).

## Publishing
- `POST .../products/{id}/publish.json` with booleans `{title, description, images, variants, tags, keyFeatures, shipping_template}`. Fails with 400 if the shop has no sales channel.
- Custom integrations confirm with `POST .../publishing_succeeded.json {external: {id, handle}}` (or `publishing_failed.json {reason}`). Until then the product is locked (up to an hour). `handle` is the public listing URL; for Productline that is `/p/<id>`.
- There is no public Printify product page. The only public link is `external.handle` from the sales channel.

## Orders (not built)
- `POST /shops/{shop}/orders.json` with `external_id`, `line_items: [{product_id, variant_id, quantity}]`, `shipping_method` (1 standard … 4 economy), `address_to`. New shops auto-approve orders after 24h; production is charged to the shop. This is what a custom checkout would call after taking payment.

## Curation choices
- Seven items that print well from a single image and span price tiers: poster, mug, tee, all-over tote, pillow, phone case, sticker. See `lib/printify/config.ts` for pins, providers, variant picks, layouts and cost estimates.
- Layouts: **placed** (gallery margin on a palette color; apparel on transparent), **tiled** (half-drop repeat with air between tiles), **full-bleed** (attention-cropped cover).
