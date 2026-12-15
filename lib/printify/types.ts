// Shapes follow https://developers.printify.com/ (REST v1). Money is integer cents.

export interface PfShop { id: number; title: string; sales_channel: string }

export interface PfBlueprint { id: number; title: string; description?: string | null; brand: string; model: string; images: string[] }
export interface PfProvider { id: number; title: string; location?: Record<string, unknown> }

export interface PfPlaceholder { position: string; width: number; height: number; decoration_method?: string }
export interface PfCatalogVariant { id: number; title: string; options: Record<string, string>; placeholders: PfPlaceholder[] }

export interface PfUpload { id: string; file_name: string; width: number; height: number; size: number; mime_type: string; preview_url: string; upload_time?: string }

export interface PfImagePlacement { id: string; x: number; y: number; scale: number; angle: number }
export interface PfPrintArea { variant_ids: number[]; placeholders: { position: string; images: PfImagePlacement[] }[]; background?: string }

export interface PfProductVariant {
  id: number;
  sku?: string;
  cost: number;
  price: number;
  title: string;
  is_enabled: boolean;
  is_default?: boolean;
  is_available?: boolean;
  options?: number[];
}

export interface PfProductImage { src: string; variant_ids: number[]; position: string; is_default: boolean; mockup_id?: string }

export interface PfProduct {
  id: string;
  title: string;
  description: string;
  tags?: string[];
  blueprint_id: number;
  print_provider_id: number;
  shop_id?: number;
  variants: PfProductVariant[];
  images: PfProductImage[];
  print_areas?: PfPrintArea[];
  external?: { id?: string; handle?: string } | null;
  visible?: boolean;
  is_locked?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface CreateProductBody {
  title: string;
  description: string;
  blueprint_id: number;
  print_provider_id: number;
  variants: { id: number; price: number; is_enabled: boolean }[];
  print_areas: PfPrintArea[];
  tags?: string[];
}

/** One curated item, resolved against the live (or mock) catalog. */
export interface ShopItem {
  key: string;
  name: string;
  label: string;
  blueprintId: number;
  blueprintTitle: string;
  brand: string;
  model: string;
  providerId: number;
  providerName: string;
  variants: PfCatalogVariant[];
  surface: "apparel" | "allover" | "paper";
  layouts: ("placed" | "tiled" | "full-bleed")[];
  defaultLayout: "placed" | "tiled" | "full-bleed";
  /** Lowest fulfillment cost among enabled variants, USD. */
  cost: number;
  costSource: "observed" | "estimate";
  /** Retail for that variant after markup, USD. */
  price: number;
  /** A blank product photo from the catalog, or a drawn blank in mock mode. */
  previewUrl: string | null;
}
