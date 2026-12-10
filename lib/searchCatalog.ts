// lib/searchCatalog.ts
import type { SearchIndexItem } from "@/app/api/search/index/route";

export interface ParsedSearchQuery {
  textTokens: string[];
  requiredDietary: string[];   // e.g. ["Halal", "Vegetarian"]
  excludedAllergens: string[]; // e.g. ["Beef", "Seafood"]
}

const EXCLUSION_RULES: Array<{ pattern: RegExp; allergen: string }> = [
  { pattern: /\b(no|without)\s+beef\b|\bbeef[- ]?free\b/gi, allergen: "Beef" },
  { pattern: /\b(no|without)\s+(seafood|prawn|prawns|shrimp|shellfish|fish)\b|\bseafood[- ]?free\b/gi, allergen: "Seafood" },
  { pattern: /\b(no|without)\s+(pork|lard)\b|\bpork[- ]?free\b/gi, allergen: "Pork" },
  { pattern: /\b(no|without)\s+(spicy|chilli|chili)\b|\bnon[- ]?spicy\b/gi, allergen: "Spicy" },
];

const DIETARY_RULES: Array<{ pattern: RegExp; tag: string }> = [
  { pattern: /\bhalal\b/gi, tag: "Halal" },
  { pattern: /\bvegetarian\b|\bveg\b/gi, tag: "Vegetarian" },
  { pattern: /\bvegan\b|\bplant[- ]?based\b/gi, tag: "Vegan" },
  { pattern: /\bgluten[- ]?free\b/gi, tag: "Gluten-Free" },
  { pattern: /\bnut[- ]?free\b|\bno\s+nuts\b/gi, tag: "Nut-Free" },
];

export function parseSearchQuery(rawQuery: string): ParsedSearchQuery {
  let working = rawQuery.toLowerCase().trim();
  const requiredDietary: string[] = [];
  const excludedAllergens: string[] = [];

  for (const rule of EXCLUSION_RULES) {
    if (rule.pattern.test(working)) {
      excludedAllergens.push(rule.allergen);
      working = working.replace(rule.pattern, " ");
    }
  }

  for (const rule of DIETARY_RULES) {
    if (rule.pattern.test(working)) {
      requiredDietary.push(rule.tag);
      working = working.replace(rule.pattern, " ");
    }
  }

  const textTokens = working
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  return { textTokens, requiredDietary, excludedAllergens };
}

export function searchCatalogItems(
  items: SearchIndexItem[],
  rawQuery: string,
  activeDietaryFilters: string[] = []
): { results: SearchIndexItem[]; parsed: ParsedSearchQuery } {
  const parsed = parseSearchQuery(rawQuery);
  const allRequiredDietary = Array.from(
    new Set([...parsed.requiredDietary, ...activeDietaryFilters.filter((f) => !f.startsWith("No "))])
  );
  const allExcludedAllergens = Array.from(
    new Set([
      ...parsed.excludedAllergens,
      ...activeDietaryFilters
        .filter((f) => f.startsWith("No "))
        .map((f) => f.replace(/^No\s+/i, "")),
    ])
  );

  const hasAnyCriteria =
    parsed.textTokens.length > 0 ||
    allRequiredDietary.length > 0 ||
    allExcludedAllergens.length > 0;

  if (!hasAnyCriteria) {
    return { results: [], parsed };
  }

  const scored = items
    .filter((item) => {
      // Must satisfy all required dietary tags
      const hasDietary = allRequiredDietary.every((req) =>
        item.dietaryTags.some((t) => t.toLowerCase() === req.toLowerCase())
      );
      if (!hasDietary) return false;

      // Must NOT contain any excluded allergens
      const hasExcluded = allExcludedAllergens.some((ex) =>
        item.allergens.some((a) => a.toLowerCase() === ex.toLowerCase())
      );
      if (hasExcluded) return false;

      return true;
    })
    .map((item) => {
      if (parsed.textTokens.length === 0) {
        return { item, score: 10 };
      }

      const titleLower = item.title.toLowerCase();
      const categoryLower = item.category.toLowerCase();
      const descLower = item.description.toLowerCase();
      const keywordsLower = item.keywords.join(" ").toLowerCase();

      let score = 0;
      for (const token of parsed.textTokens) {
        if (titleLower.includes(token)) score += 10;
        else if (categoryLower.includes(token) || keywordsLower.includes(token)) score += 6;
        else if (descLower.includes(token)) score += 3;
      }

      return { item, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);

  return { results: scored, parsed };
}