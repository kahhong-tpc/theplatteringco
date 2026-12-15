// lib/searchCatalog.ts
import type { SearchIndexItem } from "@/app/api/search/index/route";

export interface ParsedSearchQuery {
  textTokens: string[];
  requiredDietary: string[];   // e.g. ["Halal", "Vegetarian", "Non-Spicy"]
  excludedAllergens: string[]; // e.g. ["Beef", "Seafood", "Pork"]
}

const EXCLUSION_RULES: Array<{ pattern: RegExp; allergen: string }> = [
  { pattern: /\b(no|without)\s+beef\b|\bbeef[- ]?free\b/gi, allergen: "Beef" },
  {
    pattern: /\b(no|without)\s+(seafood|prawn|prawns|shrimp|shellfish|fish)\b|\bseafood[- ]?free\b/gi,
    allergen: "Seafood",
  },
  { pattern: /\b(no|without)\s+(pork|lard)\b|\bpork[- ]?free\b/gi, allergen: "Pork" },
  { pattern: /\b(no|without)\s+(dairy|milk|cheese|cream)\b|\bdairy[- ]?free\b/gi, allergen: "Dairy" },
  { pattern: /\b(no|without)\s+(egg|eggs)\b|\begg[- ]?free\b/gi, allergen: "Egg" },
  { pattern: /\b(no|without)\s+(nut|nuts|peanut|peanuts)\b|\bnut[- ]?free\b/gi, allergen: "Nuts" },
];

const DIETARY_RULES: Array<{ pattern: RegExp; tag: string }> = [
  { pattern: /\bhalal\b/gi, tag: "Halal" },
  { pattern: /\bvegetarian\b|\bveg\b/gi, tag: "Vegetarian" },
  { pattern: /\bvegan\b|\bplant[- ]?based\b/gi, tag: "Vegan" },
  { pattern: /\bgluten[- ]?free\b/gi, tag: "Gluten-Free" },
  { pattern: /\bnut[- ]?free\b|\bno\s+nuts\b/gi, tag: "Nut-Free" },
  {
    pattern: /\b(no|without)\s+(spicy|chilli|chili)\b|\bnon[- ]?spicy\b/gi,
    tag: "Non-Spicy",
  },
];

export function parseSearchQuery(rawQuery: string): ParsedSearchQuery {
  let working = rawQuery.toLowerCase().trim();
  const requiredDietary: string[] = [];
  const excludedAllergens: string[] = [];

  for (const rule of EXCLUSION_RULES) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(working)) {
      excludedAllergens.push(rule.allergen);
      rule.pattern.lastIndex = 0;
      working = working.replace(rule.pattern, " ");
    }
  }

  for (const rule of DIETARY_RULES) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(working)) {
      requiredDietary.push(rule.tag);
      rule.pattern.lastIndex = 0;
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

  const chipRequiredDietary: string[] = [];
  const chipExcludedAllergens: string[] = [];

  for (const chip of activeDietaryFilters) {
    const trimmed = chip.trim();
    if (!trimmed) continue;

    if (/^no\s+/i.test(trimmed)) {
      chipExcludedAllergens.push(trimmed.replace(/^no\s+/i, "").trim());
    } else {
      // Includes "Halal", "Vegetarian", "Non-Spicy", etc.
      chipRequiredDietary.push(trimmed);
    }
  }

  const allRequiredDietary = Array.from(
    new Set([...parsed.requiredDietary, ...chipRequiredDietary])
  );
  const allExcludedAllergens = Array.from(
    new Set([...parsed.excludedAllergens, ...chipExcludedAllergens])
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
      // Must satisfy all required dietary tags (including "Non-Spicy")
      const hasDietary = allRequiredDietary.every((req) =>
        item.dietaryTags.some((t) => t.toLowerCase() === req.toLowerCase())
      );
      if (!hasDietary) return false;

      // For allergen exclusions ("No Beef", "No Pork", etc.), skip completely untagged items
      // so static pages and unreviewed products don't falsely appear as allergen-free
      if (allExcludedAllergens.length > 0) {
        const isReviewed =
          item.dietaryTags.length > 0 || item.allergens.length > 0;
        if (!isReviewed) return false;

        const hasExcluded = allExcludedAllergens.some((ex) =>
          item.allergens.some((a) => a.toLowerCase() === ex.toLowerCase())
        );
        if (hasExcluded) return false;
      }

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