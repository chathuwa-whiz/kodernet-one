// Client-safe Product Catalogue DTOs and constants. Amounts are exact decimal strings.
// Cost is only ever filled in for holders of products.manage; Sales never receives it.

export const PRODUCT_KINDS = ['software', 'hardware', 'service', 'other'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];
export const PRODUCT_KIND_LABELS: Record<ProductKind, string> = {
  software: 'Software',
  hardware: 'Hardware',
  service: 'Service',
  other: 'Other',
};

export const PRODUCT_STATUSES = ['active', 'discontinued'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  active: 'Active',
  discontinued: 'Discontinued',
};

export const PRODUCT_PAGE_SIZE = 25;
export const MAX_PRODUCT_PAGE = 200;
export const MAX_BUNDLE_COMPONENTS = 30;
export const SKU_PATTERN = /^[A-Z0-9][A-Z0-9._-]{1,39}$/;

export interface ProductRow {
  id: number;
  sku: string;
  name: string;
  kind: ProductKind;
  isBundle: boolean;
  status: ProductStatus;
  currency: string;
  listPrice: string;
  /** null unless the viewer holds products.manage (or no cost was recorded). */
  cost: string | null;
  warrantyMonths: number | null;
  componentCount: number;
  updatedAt: string;
}

export interface ProductListView {
  actorPermissions: string[];
  counts: { active: number; discontinued: number; bundles: number };
  products: ProductRow[];
  filter: {
    status: ProductStatus | 'all';
    kind: ProductKind | 'all';
    q: string;
    page: number;
    pageCount: number;
    matching: number;
  };
}

export interface PriceRecord {
  id: number;
  listPrice: string;
  cost: string | null;
  reason: string;
  setByName: string | null;
  createdAt: string;
}

export interface BundleComponentRecord {
  componentId: number;
  sku: string;
  name: string;
  kind: ProductKind;
  status: ProductStatus;
  currency: string;
  quantity: number;
  listPrice: string;
}

export interface ProductDetailView {
  actorPermissions: string[];
  product: {
    id: number;
    sku: string;
    name: string;
    kind: ProductKind;
    description: string | null;
    isBundle: boolean;
    status: ProductStatus;
    currency: string;
    warrantyMonths: number | null;
    version: number;
    createdByName: string | null;
    createdAt: string;
    updatedAt: string;
    listPrice: string;
    cost: string | null;
  };
  prices: PriceRecord[];
  components: BundleComponentRecord[];
  /** Bundles that include this product. */
  includedIn: { id: number; sku: string; name: string }[];
  /** Active, non-bundle products that could still be added to this bundle. */
  addableComponents: { id: number; sku: string; name: string; currency: string }[];
  usage: { quotationLines: number; orderLines: number };
}

/** What the quotation editor offers: active products with a current price. Never includes cost. */
export interface CatalogueOption {
  id: number;
  sku: string;
  name: string;
  kind: ProductKind;
  currency: string;
  listPrice: string;
  isBundle: boolean;
}
