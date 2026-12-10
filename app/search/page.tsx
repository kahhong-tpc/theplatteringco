// app/search/page.tsx
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { contactInfo, searchIndex, trendingSearches } from "@/lib/data";
import { CloseIcon, SearchIcon } from "@/components/ui/Icons";
import type { SearchIndexItem } from "@/app/api/search/index/route";
import { searchCatalogItems } from "@/lib/searchCatalog";

const DIETARY_CHIPS = [
  "Halal",
  "Vegetarian",
  "No Beef",
  "No Seafood",
  "No Pork",
  "Non-Spicy",
];

const STATIC_PAGE_ITEMS: SearchIndexItem[] = (searchIndex || []).map(
  ([name, kind, href], idx) => ({
    id: `page-${idx}`,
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

function SearchResultsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [selectedChips, setSelectedChips] = useState<string[]>(() =>
    (searchParams.get("dietary") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const [liveItems, setLiveItems] = useState<SearchIndexItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setQuery(searchParams.get("q") || "");
    setSelectedChips(
      (searchParams.get("dietary") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/search/index")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.items)) {
          setLiveItems(data.items);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const syncUrl = (nextQ: string, nextChips: string[]) => {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextChips.length > 0) params.set("dietary", nextChips.join(","));
    const qs = params.toString();
    router.replace(qs ? `/search?${qs}` : "/search", { scroll: false });
  };

  const toggleChip = (chip: string) => {
    const next = selectedChips.includes(chip)
      ? selectedChips.filter((c) => c !== chip)
      : [...selectedChips, chip];
    setSelectedChips(next);
    syncUrl(query, next);
  };

  const mergedCatalog = useMemo(() => {
    const seen = new Set(
      liveItems.map((i) => `${i.href}::${i.title.toLowerCase()}`)
    );
    const extras = STATIC_PAGE_ITEMS.filter(
      (s) => !seen.has(`${s.href}::${s.title.toLowerCase()}`)
    );
    return [...liveItems, ...extras];
  }, [liveItems]);

  const { results, parsed } = useMemo(
    () => searchCatalogItems(mergedCatalog, query, selectedChips),
    [mergedCatalog, query, selectedChips]
  );

  // Deduplicate every destination page linked to the matched results
  const relatedPages = useMemo(() => {
    const map = new Map<string, { href: string; title: string; subtitle: string }>();
    for (const item of results) {
      if (!item.href) continue;
      if (!map.has(item.href)) {
        map.set(item.href, {
          href: item.href,
          title: item.price === 0 ? item.title : item.category,
          subtitle: item.price === 0 ? item.category : `Includes ${item.title}`,
        });
      }
    }
    return Array.from(map.values());
  }, [results]);

  const cateringItems = results.filter((r) => r.type === "catering");
  const deliveryItems = results.filter((r) => r.type === "delivery");
  const hasCriteria = query.trim().length > 0 || selectedChips.length > 0;

  return (
    <main className="mx-auto max-w-[1100px] px-[clamp(20px,3vw,40px)] pb-24 pt-32 text-ink">
      {/* Page Search Header */}
      <div className="border-b border-line pb-6">
        <span className="text-[11px] uppercase tracking-[0.14em] text-mute">
          Search Results
        </span>
        <div className="mt-3 flex items-center gap-4">
          <SearchIcon size={22} />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              syncUrl(e.target.value, selectedChips);
            }}
            placeholder="Search collections, catering menus, dishes or dietary needs"
            className="search-input h-14 min-w-0 flex-1 bg-transparent p-0 text-[clamp(20px,2.4vw,30px)] font-light text-ink focus:outline-none"
          />
          {hasCriteria && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSelectedChips([]);
                syncUrl("", []);
              }}
              className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent text-[13px] text-mute hover:text-ink"
            >
              <CloseIcon />
              Clear
            </button>
          )}
        </div>

        {/* Dietary Chips */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[11px] uppercase tracking-[0.14em] text-mute">
            Dietary
          </span>
          {DIETARY_CHIPS.map((chip) => {
            const active = selectedChips.includes(chip);
            return (
              <button
                key={chip}
                type="button"
                onClick={() => toggleChip(chip)}
                className={`h-8 cursor-pointer border px-3.5 text-[12px] transition-colors ${
                  active
                    ? "border-ink bg-ink text-white"
                    : "border-line bg-white text-ink-soft hover:border-ink hover:text-ink"
                }`}
              >
                {chip}
              </button>
            );
          })}
        </div>

        {(parsed.requiredDietary.length > 0 ||
          parsed.excludedAllergens.length > 0) && (
          <div className="mt-3 flex flex-wrap gap-3 text-[11px] uppercase tracking-[0.12em] text-ink-soft">
            {parsed.requiredDietary.map((tag) => (
              <span key={tag}>Filter: {tag}</span>
            ))}
            {parsed.excludedAllergens.map((ex) => (
              <span key={ex}>Excluding: {ex}</span>
            ))}
          </div>
        )}
      </div>

      {/* Results List */}
      <div className="mt-10 space-y-12">
        {loading ? (
          <p className="text-sm text-mute">Loading results...</p>
        ) : !hasCriteria ? (
          <div className="space-y-4">
            <span className="text-[11px] uppercase tracking-[0.14em] text-mute">
              Trending Searches
            </span>
            <div className="flex flex-wrap gap-2">
              {trendingSearches.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setQuery(t);
                    syncUrl(t, selectedChips);
                  }}
                  className="h-10 cursor-pointer border border-ink bg-white px-5 text-[13px] text-ink transition-colors hover:bg-ink hover:text-white"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        ) : results.length === 0 ? (
          <div className="space-y-2">
            <p className="text-base font-medium text-ink">
              Nothing found for &ldquo;{query}&rdquo;.
            </p>
            <p className="text-sm text-ink-soft">
              Our team can help at {contactInfo.phone} or {contactInfo.email}.
            </p>
          </div>
        ) : (
          <>
            {/* 1. All Related Pages */}
            <section>
              <h2 className="text-[11px] uppercase tracking-[0.14em] text-mute">
                Related Pages ({relatedPages.length})
              </h2>
              <div className="mt-3 flex flex-col">
                {relatedPages.map((page) => (
                  <Link
                    key={page.href}
                    href={page.href}
                    className="flex items-baseline justify-between gap-4 border-b border-line-faint py-4 text-ink no-underline transition-[padding] duration-300 hover:pl-1.5"
                  >
                    <div>
                      <span className="text-[18px]">{page.title}</span>
                      <span className="ml-3 text-xs text-ink-soft">
                        {page.subtitle}
                      </span>
                    </div>
                    <span className="text-xs text-mute">Open page →</span>
                  </Link>
                ))}
              </div>
            </section>

            {/* 2. Catering Items */}
            {cateringItems.length > 0 && (
              <section>
                <h2 className="text-[11px] uppercase tracking-[0.14em] text-mute">
                  Catering Menus ({cateringItems.length})
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {cateringItems.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="flex flex-col justify-between border border-line p-5 text-ink no-underline transition-colors hover:border-ink"
                    >
                      <div>
                        <span className="text-[11px] uppercase tracking-[0.12em] text-mute">
                          {item.category}
                        </span>
                        <h3 className="mt-1 text-lg font-normal">{item.title}</h3>
                        {item.description && (
                          <p className="mt-1.5 line-clamp-2 text-xs text-ink-soft">
                            {item.description}
                          </p>
                        )}
                      </div>
                      <div className="mt-4 flex items-center justify-between text-xs">
                        <span className="font-medium">
                          {item.price > 0
                            ? `$${item.price.toFixed(2)} / pax`
                            : "Explore Menu"}
                        </span>
                        <span className="underline">View →</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Delivery Items */}
            {deliveryItems.length > 0 && (
              <section>
                <h2 className="text-[11px] uppercase tracking-[0.14em] text-mute">
                  Delivery &amp; Platters ({deliveryItems.length})
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {deliveryItems.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="flex flex-col justify-between border border-line p-5 text-ink no-underline transition-colors hover:border-ink"
                    >
                      <div>
                        <span className="text-[11px] uppercase tracking-[0.12em] text-mute">
                          {item.category}
                        </span>
                        <h3 className="mt-1 text-lg font-normal">{item.title}</h3>
                        {item.description && (
                          <p className="mt-1.5 line-clamp-2 text-xs text-ink-soft">
                            {item.description}
                          </p>
                        )}
                      </div>
                      <div className="mt-4 flex items-center justify-between text-xs">
                        <span className="font-medium">
                          {item.price > 0
                            ? `$${item.price.toFixed(2)}`
                            : "Explore Item"}
                        </span>
                        <span className="underline">View →</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-[1100px] px-[clamp(20px,3vw,40px)] py-32 text-sm text-mute">
          Loading search...
        </main>
      }
    >
      <SearchResultsContent />
    </Suspense>
  );
}