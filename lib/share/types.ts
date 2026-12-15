export type ShareStep = "uploading" | "designing" | "building" | "ready" | "failed";

export interface SharePrice {
  amount: string;
  currency: string | null;
}

/** One share, from the incoming image through a priced Printify product. */
export interface ShareRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  step: ShareStep;
  visited: ShareStep[];
  /** What the person typed, if anything. Used to pick the item and the layout. */
  prompt: string;
  /** No prompt and no item: the server picks, and the reveal names it. */
  surprise: boolean;
  /** A curated item key from lib/printify/config.ts, e.g. "pillow". */
  categoryId: string | null;
  categoryName: string | null;
  /** Page or post that was shared, when the image came from a link. */
  sourceUrl?: string;
  /** Host of this app, so a same-server fixture can be fetched. Other private hosts stay blocked. */
  allowHost?: string;
  /** Small JPEG data URL for the gallery. */
  sourceThumb: string;
  /** JPEG bytes, kept only until the print file is uploaded to Printify. */
  imageBase64?: string;
  width?: number;
  height?: number;
  palette?: string[];
  mood?: string;
  layout?: "placed" | "tiled" | "full-bleed";
  /** "Your surprise: a pillow, $32" once a surprise is priced. */
  reveal?: string;
  uploadId?: string;
  designWidth?: number;
  designHeight?: number;
  productId?: string;
  productImage?: string;
  price?: SharePrice | null;
  title?: string;
  maker?: string | null;
  selectionLabel?: string;
  productUrl?: string;
  printifyUrl?: string | null;
  imageFetchedAt?: string;
  error?: string;
  warning?: string;
  retries?: number;
  lockUntil?: number;
}

/** A file handed over by the system share sheet before the person adds a prompt. */
export interface PendingShare {
  id: string;
  createdAt: string;
  expiresAt: string;
  dataUrl: string;
  title: string;
  text: string;
  url: string;
}

export interface ShareView {
  shareId: string;
  step: ShareStep;
  prompt: string;
  surprise: boolean;
  reveal: string | null;
  sourceUrl: string | null;
  categoryId: string | null;
  categoryName: string | null;
  sourceThumb: string;
  title: string | null;
  maker: string | null;
  selectionLabel: string | null;
  productId: string | null;
  imageUrl: string | null;
  price: SharePrice | null;
  /** This site's page for the product. */
  productUrl: string | null;
  /** The product in the Printify editor, live mode only. */
  printifyUrl: string | null;
  error: string | null;
  warning: string | null;
  visited: ShareStep[];
  createdAt: string;
  updatedAt: string;
  store: "kv" | "blob" | "memory";
  notice: string | null;
}
