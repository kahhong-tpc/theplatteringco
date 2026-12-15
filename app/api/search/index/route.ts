// app/api/search/index/route.ts
import { NextResponse } from "next/server";
import { createClient, OAuthStrategy } from "@wix/sdk";
import { products, collections } from "@wix/stores";

export const revalidate = 300;

export interface SearchIndexItem {
  id: string;
  type: "catering" | "delivery";
  title: string;
  description: string;
  category: string;
  href: string;
  price: number;
  imageUrl?: string;
  dietaryTags: string[];
  allergens: string[];
  keywords: string[];
}

const storesClient = createClient({
  modules: { products, collections },
  auth: OAuthStrategy({
    clientId: process.env.NEXT_PUBLIC_WIX_CLIENT_ID!,
  }),
});

function extractAdditionalInfoTags(p: any): {
  dietaryTags: string[];
  allergens: string[];
} {
  const dietarySet = new Set<string>();
  const allergenSet = new Set<string>();

  const sections: Array<{ title?: string; description?: string }> =
    Array.isArray(p.additionalInfoSections) ? p.additionalInfoSections : [];

  for (const sec of sections) {
    const title = String(sec.title || "").trim().toLowerCase();
    const cleanText = String(sec.description || "")
      .replace(/<[^>]+>/g, " ")
      .trim();

    if (!cleanText) continue;

    const tokens = cleanText
      .split(/[,;|•\n]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (title === "dietary" || title === "dietary tags") {
      for (const t of tokens) dietarySet.add(t);
    } else if (title === "allergens" || title === "contains") {
      for (const t of tokens) allergenSet.add(t);
    }
  }

  return {
    dietaryTags: Array.from(dietarySet),
    allergens: Array.from(allergenSet),
  };
}

function resolveProductPrice(p: any): number {
  return Number(
    p.priceData?.price ??
      p.price?.price ??
      p.actualPriceRange?.minValue?.amount ??
      0
  );
}

function resolveProductImage(p: any): string {
  return (
    p.media?.mainMedia?.image?.url ||
    p.mainMedia?.image?.url ||
    (typeof p.mainMedia === "string" ? p.mainMedia : "") ||
    ""
  );
}

function stripBracketPrefix(name: string): string {
  return name.replace(/^\[(catering|delivery)\]\s*/i, "").trim();
}

export async function GET() {
  try {
    const [productsRes, collectionsRes] = await Promise.all([
      storesClient.products.queryProducts().limit(100).find(),
      storesClient.collections.queryCollections().limit(100).find(),
    ]);

    const collectionMap = new Map<string, { name: string; slug: string }>();
    for (const col of collectionsRes?.items || []) {
      if (col._id) {
        collectionMap.set(String(col._id), {
          name: String(col.name || "").trim(),
          slug: String(col.slug || "").trim(),
        });
      }
    }

    const rawProducts = productsRes?.items || [];

    const items: SearchIndexItem[] = rawProducts
      .filter((p: any) => p.visible !== false)
      .flatMap((p: any): SearchIndexItem[] => {
        const title = String(p.name || p.title || "").trim();
        if (!title) return [];

        const slug = String(p.slug || "").trim();
        const rawDesc = String(p.description || "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim();

        const colIds: string[] = p.collectionIds || [];
        const matchedCols = colIds
          .map((id) => collectionMap.get(String(id)))
          .filter(
            (c): c is { name: string; slug: string } =>
              Boolean(c) && c!.name.toLowerCase() !== "all products"
          );

        const cateringCols = matchedCols.filter((c) =>
          /^\[catering\]/i.test(c.name)
        );
        const deliveryCols = matchedCols.filter((c) =>
          /^\[delivery\]/i.test(c.name)
        );

        if (cateringCols.length === 0 && deliveryCols.length === 0) {
          return [];
        }

        const { dietaryTags, allergens } = extractAdditionalInfoTags(p);

        if (cateringCols.length > 0) {
          return cateringCols.map((col): SearchIndexItem => {
            const cleanCategory = stripBracketPrefix(col.name) || "Catering";
            return {
              id: `${p._id}-${col.slug || col.name}`,
              type: "catering",
              title,
              description: rawDesc.slice(0, 180),
              category: cleanCategory,
              href: col.slug ? `/catering/${col.slug}` : "/catering",
              price: resolveProductPrice(p),
              imageUrl: resolveProductImage(p),
              dietaryTags,
              allergens,
              keywords: [
                col.name,
                cleanCategory,
                col.slug,
                ...dietaryTags,
                ...allergens,
              ],
            };
          });
        }

        const primaryDeliveryCol = deliveryCols[0];
        const cleanDeliveryCategory =
          stripBracketPrefix(primaryDeliveryCol.name) || "Delivery";

        return [
          {
            id: String(p._id || p.id),
            type: "delivery",
            title,
            description: rawDesc.slice(0, 180),
            category: cleanDeliveryCategory,
            href: slug ? `/delivery/${slug}` : "/delivery",
            price: resolveProductPrice(p),
            imageUrl: resolveProductImage(p),
            dietaryTags,
            allergens,
            keywords: [
              ...deliveryCols.flatMap((c) => [
                c.name,
                stripBracketPrefix(c.name),
                c.slug,
              ]),
              ...dietaryTags,
              ...allergens,
            ],
          },
        ];
      });

    return NextResponse.json({ items });
  } catch (err: any) {
    console.error("GET /api/search/index error:", err);
    return NextResponse.json(
      { items: [], error: err?.message || "Failed to load Store Products" },
      { status: 500 }
    );
  }
}