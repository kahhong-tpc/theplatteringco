// lib/wixStores.ts
import { createClient, ApiKeyStrategy, OAuthStrategy } from "@wix/sdk";
import { collections, products } from "@wix/stores";
import { items } from "@wix/data";

const DELIVERY_PREFIX = "[Delivery]";
const BLACKOUT_COLLECTION_ID = "CategoryBlackoutDates";

export interface BlackoutDateRule {
  _id: string;
  startDate: string;
  endDate?: string;
  categoryIds?: string[];
  reason?: string;
}

export interface DeliveryProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  formattedPrice: string;
  imageUrl: string;
  sku: string;
  collectionIds: string[];
  tags: string[]; // Normalized lowercase tags for Format, Dietary, Course filtering
  inStock: boolean;
}

export interface DeliveryCategorySection {
  id: string;
  name: string;
  slug: string;
  items: DeliveryProduct[];
}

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

function mapStoreProduct(
  p: any,
  collectionNameById: Map<string, string>
): DeliveryProduct {
  const numericPrice = Number(p.priceData?.price ?? p.price?.price ?? 0);
  return {
    id: String(p._id),
    slug: String(p.slug || p._id),
    name: String(p.name || "").trim(),
    description: String(p.description || "").trim(),
    price: numericPrice,
    formattedPrice:
      p.priceData?.formatted?.price ||
      p.price?.formatted?.price ||
      `$${numericPrice.toFixed(2)}`,
    imageUrl: resolveWixImageUrl(p.media?.mainMedia?.image?.url),
    sku: String(p.sku || "").trim(),
    collectionIds: Array.isArray(p.collectionIds) ? p.collectionIds : [],
    tags: extractProductTags(p, collectionNameById),
    inStock: p.stock?.inStock ?? true,
  };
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

export async function getDeliveryCatalogData(
  orderedCategoryNames?: string[]
): Promise<{
  sections: DeliveryCategorySection[];
  blackoutDates: BlackoutDateRule[];
}> {
  const storefrontWix = await getStorefrontClient();
  const cmsWix = getCmsAdminClient();

  const [collectionsRes, productsRes, blackoutRes] = await Promise.all([
    storefrontWix.collections.queryCollections().find(),
    storefrontWix.products.queryProducts().limit(100).find(),
    cmsWix
      ? cmsWix.items
          .query(BLACKOUT_COLLECTION_ID)
          .limit(200)
          .find()
          .catch(() => ({ items: [] }))
      : Promise.resolve({ items: [] }),
  ]);

  const allCollections = collectionsRes.items || [];
  const collectionNameById = new Map<string, string>();
  allCollections.forEach((c: any) => {
    if (c?._id && c?.name) {
      collectionNameById.set(String(c._id), String(c.name));
    }
  });

  const mappedProducts = (productsRes.items || []).map((p: any) =>
    mapStoreProduct(p, collectionNameById)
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
}

export async function getDeliveryProductBySlug(
  slug: string
): Promise<DeliveryProduct | null> {
  const storefrontWix = await getStorefrontClient();
  const [collectionsRes, res] = await Promise.all([
    storefrontWix.collections.queryCollections().find(),
    storefrontWix.products.queryProducts().eq("slug", slug).limit(1).find(),
  ]);

  const collectionNameById = new Map<string, string>();
  (collectionsRes.items || []).forEach((c: any) => {
    if (c?._id && c?.name) {
      collectionNameById.set(String(c._id), String(c.name));
    }
  });

  const p: any = res.items?.[0];
  if (!p) return null;
  return mapStoreProduct(p, collectionNameById);
}