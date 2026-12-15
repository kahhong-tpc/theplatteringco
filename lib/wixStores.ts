// lib/wixStores.ts
import { createClient, ApiKeyStrategy, OAuthStrategy } from "@wix/sdk";
import { collections, products } from "@wix/stores";
import { items } from "@wix/data";
import { unstable_cache } from "next/cache";

const DELIVERY_PREFIX = "[Delivery]";
const BLACKOUT_COLLECTION_ID = "CategoryBlackoutDates";
const QUANTITY_RULES_COLLECTION_ID = "DeliveryQuantityRules";

export interface BlackoutDateRule {
  _id: string;
  startDate: string;
  endDate?: string;
  categoryIds?: string[];
  reason?: string;
}

export interface ProductPurchaseOption {
  id: string;
  label: string;
  price: number;
  formattedPrice: string;
  inStock?: boolean;
  images?: string[];
  description?: string;
  choices?: Record<string, string>;
}

export interface DeliveryProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  formattedPrice: string;
  imageUrl: string;
  images: string[];
  sku: string;
  collectionIds: string[];
  tags: string[];
  inStock: boolean;
  minOrderQty: number;
  qtyStep: number;
  options?: ProductPurchaseOption[];
}

export interface DeliveryCategorySection {
  id: string;
  name: string;
  slug: string;
  items: DeliveryProduct[];
}

type QuantityRulesMap = Map<string, { minOrderQty: number; qtyStep: number }>;

async function getStorefrontClient() {
  const client = createClient({
    modules: { collections, products },
    auth: OAuthStrategy({
      clientId: process.env.NEXT_PUBLIC_WIX_CLIENT_ID!,
    }),
  });

  const tokens = await client.auth.generateVisitorTokens();
  client.auth.setTokens(tokens);
  return client;
}

async function getStorefrontDataClient() {
  const client = createClient({
    modules: { collections, products, items },
    auth: OAuthStrategy({
      clientId: process.env.NEXT_PUBLIC_WIX_CLIENT_ID!,
    }),
  });

  const tokens = await client.auth.generateVisitorTokens();
  client.auth.setTokens(tokens);
  return client;
}

function getCmsAdminClient() {
  if (!process.env.WIX_API_KEY || !process.env.WIX_SITE_ID) {
    return null;
  }

  return createClient({
    modules: { items },
    auth: ApiKeyStrategy({
      apiKey: process.env.WIX_API_KEY,
      siteId: process.env.WIX_SITE_ID,
    }),
  });
}

function resolveWixImageUrl(rawImage?: string): string {
  if (!rawImage) return "";
  if (rawImage.startsWith("http")) return rawImage;
  const match = rawImage.match(/^wix:image:\/\/v1\/([^/#]+)/);
  return match ? `https://static.wixstatic.com/media/${match[1]}` : "";
}

function toIsoDate(val: unknown): string {
  if (!val) return "";
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function extractProductTags(
  p: any,
  collectionNameById: Map<string, string>
): string[] {
  const tagSet = new Set<string>();

  // 1. Any Wix Store collections assigned to this product (e.g. "Vegetarian", "Mains", "To Share")
  if (Array.isArray(p.collectionIds)) {
    for (const colId of p.collectionIds) {
      const colName = collectionNameById.get(String(colId));
      if (colName) {
        tagSet.add(colName.replace(/^\[Delivery\]\s*/i, "").trim().toLowerCase());
      }
    }
  }

  // 2. Product ribbons (e.g. "Vegetarian", "Nut-free")
  if (Array.isArray(p.ribbons)) {
    for (const r of p.ribbons) {
      const text = typeof r === "string" ? r : r?.text;
      if (text) tagSet.add(String(text).trim().toLowerCase());
    }
  }

  // 3. Optional Additional Info Sections titled "Dietary", "Format", "Course", or "Tags"
  if (Array.isArray(p.additionalInfoSections)) {
    for (const sec of p.additionalInfoSections) {
      const title = String(sec?.title || "").trim().toLowerCase();
      if (["dietary", "format", "course", "tags"].includes(title) && sec?.description) {
        String(sec.description)
          .replace(/<[^>]*>/g, ",")
          .split(/[,;|]+/)
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
          .forEach((t) => tagSet.add(t));
      }
    }
  }

  return Array.from(tagSet);
}

function stripHtml(html?: string): string {
  if (!html) return "";
  return html
    .replace(/<\/(p|div|li|br)\s*>/gi, "\n") // preserve paragraph/line breaks
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "") // strip remaining HTML tags (<p>, <span>, etc.)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function mapStoreProduct(
  p: any,
  collectionNameById: Map<string, string>,
  rulesMap?: QuantityRulesMap
): DeliveryProduct {
  const numericPrice = Number(p.priceData?.price ?? p.price?.price ?? 0);
  const mainImageUrl = resolveWixImageUrl(p.media?.mainMedia?.image?.url);

  const mediaItemUrls = Array.isArray(p.media?.items)
    ? p.media.items
        .map((m: any) => resolveWixImageUrl(m?.image?.url || m?.url))
        .filter(Boolean)
    : [];

  const images = Array.from(
    new Set([mainImageUrl, ...mediaItemUrls].filter(Boolean))
  ).slice(0, 5);

  const choiceImagesMap = new Map<string, string[]>();
  if (Array.isArray(p.productOptions)) {
    for (const opt of p.productOptions) {
      if (!Array.isArray(opt?.choices)) continue;
      for (const choice of opt.choices) {
        const keys = [choice?.description, choice?.value]
          .filter(Boolean)
          .map((s) => String(s).trim().toLowerCase());

        const mainChoiceUrl = resolveWixImageUrl(
          choice?.media?.mainMedia?.image?.url
        );
        const itemChoiceUrls = Array.isArray(choice?.media?.items)
          ? choice.media.items
              .map((m: any) => resolveWixImageUrl(m?.image?.url || m?.url))
              .filter(Boolean)
          : [];

        const urls = Array.from(
          new Set([mainChoiceUrl, ...itemChoiceUrls].filter(Boolean))
        ).slice(0, 5);

        if (urls.length > 0) {
          for (const k of keys) {
            choiceImagesMap.set(k, urls);
          }
        }
      }
    }
  }

  // 1. Variant-managed products (manageVariants === true)
  const variantOptions: ProductPurchaseOption[] =
    p.manageVariants && Array.isArray(p.variants)
      ? p.variants
          .filter((v: any) => v?.variant?.visible !== false)
          .map((v: any) => {
            const choiceValues = v?.choices
              ? Object.values(v.choices).filter(Boolean).map(String)
              : [];
            const label = choiceValues.join(" / ");

            const vMedia = v?.variant?.media || v?.media;
            const vMainUrl = resolveWixImageUrl(
              vMedia?.mainMedia?.image?.url || v?.variant?.image?.url
            );
            const vItemUrls = Array.isArray(vMedia?.items)
              ? vMedia.items
                  .map((m: any) => resolveWixImageUrl(m?.image?.url || m?.url))
                  .filter(Boolean)
              : [];

            const fromChoice = choiceValues.flatMap(
              (val) => choiceImagesMap.get(val.trim().toLowerCase()) || []
            );

            const variantImages = Array.from(
              new Set([vMainUrl, ...vItemUrls, ...fromChoice].filter(Boolean))
            ).slice(0, 5);

            const variantPrice = Number(
              v?.variant?.priceData?.price ?? numericPrice
            );
            const variantFormattedPrice =
              v?.variant?.priceData?.formatted?.price ||
              `S$${variantPrice.toFixed(2)}`;

            const sepMatch = label.match(/\s+[—–-]\s+/);
            const shortLabel = sepMatch
              ? label.slice(0, sepMatch.index).trim()
              : label.trim();
            const variantDesc = sepMatch
              ? label.slice((sepMatch.index ?? 0) + sepMatch[0].length).trim()
              : undefined;

            return {
              id: String(v._id),
              label: shortLabel.trim(),
              description: variantDesc?.trim(),
              price: variantPrice,
              formattedPrice: variantFormattedPrice,
              inStock: v?.stock?.inStock ?? true,
              images: variantImages.length > 0 ? variantImages : undefined,
              choices: v?.choices || undefined,
            };
          })
          .filter((opt: ProductPurchaseOption) => Boolean(opt.label))
      : [];

  // 2. Fallback when product has productOptions but manageVariants is false
  const choiceOnlyOptions: ProductPurchaseOption[] =
    variantOptions.length === 0 &&
    Array.isArray(p.productOptions) &&
    p.productOptions.length > 0 &&
    Array.isArray(p.productOptions[0]?.choices)
      ? p.productOptions[0].choices
          .filter((c: any) => c?.visible !== false && c?.value)
          .map((c: any, idx: number) => {
            const optionName = String(p.productOptions[0].name || "Option");
            const rawVal = String(c.value).trim();
            const sepMatch = rawVal.match(/\s+[—–-]\s+/);
            const shortLabel = sepMatch
              ? rawVal.slice(0, sepMatch.index).trim()
              : rawVal;
            const desc = sepMatch
              ? rawVal.slice((sepMatch.index ?? 0) + sepMatch[0].length).trim()
              : undefined;

            return {
              id: `choice_${idx}_${rawVal}`,
              label: shortLabel,
              description: desc,
              price: numericPrice,
              formattedPrice:
                p.priceData?.formatted?.price || `S$${numericPrice.toFixed(2)}`,
              inStock: c?.inStock ?? true,
              images: choiceImagesMap.get(rawVal.toLowerCase()),
              choices: { [optionName]: rawVal },
            };
          })
      : [];

  const options = variantOptions.length > 0 ? variantOptions : choiceOnlyOptions;

  const productId = String(p._id);
  const rule = rulesMap?.get(productId);

  return {
    id: productId,
    slug: String(p.slug || p._id),
    name: String(p.name || "").trim(),
    description: stripHtml(p.description),
    price: numericPrice,
    formattedPrice:
      p.priceData?.formatted?.price ||
      p.price?.formatted?.price ||
      `$${numericPrice.toFixed(2)}`,
    imageUrl: mainImageUrl || images[0] || "",
    images,
    sku: String(p.sku || "").trim(),
    collectionIds: Array.isArray(p.collectionIds) ? p.collectionIds : [],
    tags: extractProductTags(p, collectionNameById),
    inStock: p.stock?.inStock ?? true,
    minOrderQty: rule?.minOrderQty ?? 1,
    qtyStep: rule?.qtyStep ?? 1,
    options: options.length > 0 ? options : undefined,
  };
}

async function buildQuantityRulesMap(rows: any[]): Promise<QuantityRulesMap> {
  const map: QuantityRulesMap = new Map();
  if (rows.length === 0) return map;

  const storefrontDataWix = await getStorefrontDataClient();

  for (const row of rows) {
    const ruleId = String(row?._id || row?.data?._id || "");
    const data = row?.data || row || {};
    const minOrderQty = Math.max(1, Math.floor(Number(data.minOrderQty || 1)));
    const qtyStep = Math.max(1, Math.floor(Number(data.qtyStep || 1)));

    let linkedProducts: any[] = Array.isArray(data.products)
      ? data.products
      : Array.isArray(row?.products)
      ? row.products
      : [];

    if (linkedProducts.length === 0 && ruleId) {
      try {
        const refRes = await storefrontDataWix.items.queryReferenced(
          QUANTITY_RULES_COLLECTION_ID,
          ruleId,
          "products",
          { limit: 100 }
        );
        linkedProducts = refRes.items || [];
      } catch (err) {
        console.warn(`[QuantityRules] Skipping rule ${ruleId}:`, err);
      }
    }

    for (const prod of linkedProducts) {
      const productId =
        typeof prod === "string" ? prod : String(prod?._id || prod?.id || "");
      if (!productId) continue;
      map.set(productId, { minOrderQty, qtyStep });
    }
  }

  return map;
}

function mapBlackoutRules(rows: any[]): BlackoutDateRule[] {
  return rows
    .map((row) => {
      const data = row?.data || row || {};
      const startDate = toIsoDate(data.startDate || data.date);
      const endDate = toIsoDate(data.endDate);
      const rawCats =
        data.categoryIds ||
        data.categories ||
        data.collections ||
        [];

      const categoryIds = Array.isArray(rawCats)
        ? rawCats
            .map((c: any) =>
              typeof c === "string" ? c : String(c?._id || c?.id || "")
            )
            .filter(Boolean)
        : [];

      return {
        _id: String(row?._id || data._id || Math.random()),
        startDate,
        endDate: endDate || undefined,
        categoryIds,
        reason: data.reason ? String(data.reason) : undefined,
      };
    })
    .filter((rule) => Boolean(rule.startDate));
}

const fetchDeliveryCatalogDataUncached = async (
  orderedCategoryNames?: string[]
): Promise<{
  sections: DeliveryCategorySection[];
  blackoutDates: BlackoutDateRule[];
}> => {
  const storefrontWix = await getStorefrontClient();
  const cmsWix = getCmsAdminClient();

  const [collectionsRes, productsRes, blackoutRes, qtyRulesRes] =
    await Promise.all([
      storefrontWix.collections.queryCollections().find(),
      storefrontWix.products.queryProducts().limit(100).find(),
      cmsWix
        ? cmsWix.items
            .query(BLACKOUT_COLLECTION_ID)
            .limit(200)
            .find()
            .catch(() => ({ items: [] }))
        : Promise.resolve({ items: [] }),
      cmsWix
        ? cmsWix.items
            .query(QUANTITY_RULES_COLLECTION_ID)
            .limit(100)
            .find()
            .catch((err) => {
              console.error("[QuantityRules] Query failed:", err);
              return { items: [] };
            })
        : Promise.resolve({ items: [] }),
    ]);

  const rulesMap = await buildQuantityRulesMap(qtyRulesRes.items || []);

  const allCollections = collectionsRes.items || [];
  const collectionNameById = new Map<string, string>();
  allCollections.forEach((c: any) => {
    if (c?._id && c?.name) {
      collectionNameById.set(String(c._id), String(c.name));
    }
  });

  const mappedProducts = (productsRes.items || []).map((p: any) =>
    mapStoreProduct(p, collectionNameById, rulesMap)
  );
  const blackoutDates = mapBlackoutRules(blackoutRes.items || []);

  const deliveryCollections = allCollections.filter(
    (c: any) =>
      c.visible !== false &&
      String(c.name || "")
        .trim()
        .toLowerCase()
        .startsWith(DELIVERY_PREFIX.toLowerCase())
  );

  const sections: DeliveryCategorySection[] = deliveryCollections
    .map((col: any) => ({
      id: String(col._id),
      name: String(col.name).replace(/^\[Delivery\]\s*/i, "").trim(),
      slug: String(col.slug || col._id),
      items: mappedProducts.filter((prod) =>
        prod.collectionIds.includes(String(col._id))
      ),
    }))
    .filter((section) => section.items.length > 0);

  if (orderedCategoryNames && orderedCategoryNames.length > 0) {
    sections.sort((a, b) => {
      const idxA = orderedCategoryNames.findIndex(
        (n) => n.toLowerCase() === a.name.toLowerCase()
      );
      const idxB = orderedCategoryNames.findIndex(
        (n) => n.toLowerCase() === b.name.toLowerCase()
      );
      return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
    });
  }

  return { sections, blackoutDates };
};

export const getDeliveryCatalogData = unstable_cache(
  fetchDeliveryCatalogDataUncached,
  ["delivery-catalog-data"],
  { revalidate: 300, tags: ["delivery-catalog", "quantity-rules"] }
);

const fetchDeliveryProductBySlugUncached = async (
  slug: string
): Promise<DeliveryProduct | null> => {
  const storefrontWix = await getStorefrontClient();
  const cmsWix = getCmsAdminClient();

  const [collectionsRes, res, qtyRulesRes] = await Promise.all([
    storefrontWix.collections.queryCollections().find(),
    storefrontWix.products.queryProducts().eq("slug", slug).limit(1).find(),
    cmsWix
      ? cmsWix.items
          .query(QUANTITY_RULES_COLLECTION_ID)
          .limit(100)
          .find()
          .catch((err) => {
            console.error("[QuantityRules][Slug] Query failed:", err);
            return { items: [] };
          })
      : Promise.resolve({ items: [] }),
  ]);

  const rulesMap = await buildQuantityRulesMap(qtyRulesRes.items || []);

  const collectionNameById = new Map<string, string>();
  (collectionsRes.items || []).forEach((c: any) => {
    if (c?._id && c?.name) {
      collectionNameById.set(String(c._id), String(c.name));
    }
  });

  const p: any = res.items?.[0];
  if (!p) return null;
  return mapStoreProduct(p, collectionNameById, rulesMap);
};

export const getDeliveryProductBySlug = unstable_cache(
  fetchDeliveryProductBySlugUncached,
  ["delivery-product-by-slug"],
  { revalidate: 300, tags: ["delivery-catalog", "quantity-rules"] }
);