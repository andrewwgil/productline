# Share to My Shop

You are looking at an Instagram post. You tap Share, then My Shop. You are done. A surprise priced product shows up in your Printify shop.

The post's picture is printed on the product as-is, so use work you made or have the rights to sell. You do not type a prompt, and you do not pick a product.

## Before you start

- Production: [https://productline.vercel.app/share](https://productline.vercel.app/share)
- Local: `npm run dev`, then [http://localhost:3000/share](http://localhost:3000/share)
- No `PRINTIFY_API_TOKEN` is fine. The mock walks the same steps, draws a mockup, and returns a price, including the surprise line. With a token, the product lands in the shop named by `PRINTIFY_SHOP_ID`.
- Phone, Android: install the page first so the share sheet has somewhere to go. Open `/share`, use the install banner, or Chrome's menu → Install app. The app is named **My Shop**.
- iPhone: Safari → Share → Add to Home Screen. iOS will not hand an Instagram post to the PWA from the share sheet. Paste the post link in the app and tap **Save to My Shop**.

## The demo

1. **The post.** On the phone, open an Instagram post (an X post, a Pinterest pin, or any page with a picture works the same way).
2. **Share it.** Tap Share, then **My Shop**. You should see "Saved to My Shop. Your surprise is being made." You can leave.
3. **What happened.** The server pulled the post's main image (`og:image`, or `twitter:image`, or the largest picture on the page), picked a product from the curated Printify catalog (skipping the last three surprises, leaning toward one that suits the picture's shape and colors), laid the image out as a print file, uploaded it, created the product, and priced it from Printify's real cost plus the shop markup.
4. **The surprise.** Open **My Shop** (`/shared`), newest first. The card reads like "Your surprise: a pillow, $24", with Printify's mockup and **See the product**, which opens `/p/<id>`. From the line's product page, **Publish** sends it to the shop's sales channel.

## If you want to steer it

On `/share`, or in the extension under **Customize**, a prompt or a product is optional. "A mug with this as a repeat" picks the mug and tiles the image. "Edge to edge" covers, "framed" places it with a margin.

## The extension

Load `extension/` unpacked. There is no Printify token in it.

- Right-click an image, a page, or a link → **Save to My Shop**.
- Click the toolbar button. It saves the tab's main image, or a capture of the tab.
- The badge counts products still being made. The notification names the surprise and the price. Click it to open `/shared`.

## If you only have a laptop

1. `npm run dev`
2. Open `/share`, drop any jpeg or paste a page link, tap **Save to My Shop**. Leave the prompt empty.
3. Open `/shared` and read the surprise on the card.
