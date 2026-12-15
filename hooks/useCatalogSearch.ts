// hooks/useCatalogSearch.ts
"use client";

import { useEffect, useMemo, useState } from "react";
import { searchIndex } from "@/lib/data";
import type { SearchIndexItem } from "@/app/api/search/index/route";
import { searchCatalogItems } from "@/lib/searchCatalog";

export const DIETARY_CHIPS = [
  "Halal",
  "Vegetarian",
  "No Beef",
  "No Seafood",
  "No Pork",
  "Non-Spicy",
];

const STATIC_FALLBACK_ITEMS: SearchIndexItem[] = (searchIndex || []).map(
  ([name, kind, href], idx) => ({
    id: `static-${idx}`,
    type: href?.startsWith("/delivery") ? "delivery" : "catering",
    title: name,
    description: "",
    category: kind,
    href,
    price: 0,
    dietaryTags: [],
    allergens: [],
    keywords: [kind],
  })
);

let cachedSearchIndex: SearchIndexItem[] | null = null;
let inflightRequest: Promise<SearchIndexItem[]> | null = null;

function fetchSearchIndexOnce(): Promise<SearchIndexItem[]> {
  if (cachedSearchIndex) return Promise.resolve(cachedSearchIndex);
  if (!inflightRequest) {
    inflightRequest = fetch("/api/search/index")
      .then((res) => res.json())
      .then((data) => {
        const items = Array.isArray(data.items) ? data.items : [];
        cachedSearchIndex = items;
        return items;
      })
      .catch(() => [])
      .finally(() => {
        inflightRequest = null;
      });
  }
  return inflightRequest;
}

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

export function useCatalogSearch({
  query,
  selectedChips,
  debounceMs = 300,
  minQueryLength = 2,
}: {
  query: string;
  selectedChips: string[];
  debounceMs?: number;
  minQueryLength?: number;
}) {
  const debouncedQuery = useDebouncedValue(query, debounceMs);
  const [liveItems, setLiveItems] = useState<SearchIndexItem[]>(
    () => cachedSearchIndex ?? []
  );
  const [loading, setLoading] = useState(!cachedSearchIndex);

  useEffect(() => {
    let cancelled = false;
    fetchSearchIndexOnce().then((items) => {
      if (!cancelled) {
        setLiveItems(items);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const mergedCatalog = useMemo(() => {
    const seen = new Set(
      liveItems.map((i) => `${i.href}::${i.title.toLowerCase()}`)
    );
    const extras = STATIC_FALLBACK_ITEMS.filter(
      (s) => !seen.has(`${s.href}::${s.title.toLowerCase()}`)
    );
    return [...liveItems, ...extras];
  }, [liveItems]);

  const availableChips = useMemo(() => {
    const presentDietary = new Set(
      liveItems.flatMap((i) => i.dietaryTags.map((t) => t.toLowerCase()))
    );
    const presentAllergens = new Set(
      liveItems.flatMap((i) => i.allergens.map((a) => a.toLowerCase()))
    );

    return DIETARY_CHIPS.filter((chip) => {
      const lower = chip.toLowerCase();
      if (lower.startsWith("no ")) {
        return presentAllergens.has(lower.slice(3));
      }
      if (lower === "non-spicy") {
        return presentDietary.has("non-spicy") || presentAllergens.has("spicy");
      }
      return presentDietary.has(lower);
    });
  }, [liveItems]);

  const effectiveQuery =
    debouncedQuery.trim().length >= minQueryLength || selectedChips.length > 0
      ? debouncedQuery
      : "";

  const searchResult = useMemo(
    () => searchCatalogItems(mergedCatalog, effectiveQuery, selectedChips),
    [mergedCatalog, effectiveQuery, selectedChips]
  );

  return {
    ...searchResult,
    debouncedQuery,
    availableChips,
    loading,
  };
}