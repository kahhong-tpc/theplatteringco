// components/layout/SearchPanel.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { searchIndex, trendingSearches } from "@/lib/data";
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

export default function SearchPanel({
  closing,
  onClose,
}: {
  closing: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [liveItems, setLiveItems] = useState<SearchIndexItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/search/index")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.items)) {
          setLiveItems(data.items);
        }
      })
      .catch(() => {});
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

  const { results: hits } = useMemo(
    () => searchCatalogItems(mergedCatalog, query, selectedChips),
    [mergedCatalog, query, selectedChips]
  );

  const hasCriteria = query.trim().length > 0 || selectedChips.length > 0;

  const goToSearchPage = (nextQ = query, nextChips = selectedChips) => {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextChips.length > 0) params.set("dietary", nextChips.join(","));
    const qs = params.toString();
    onClose();
    router.push(qs ? `/search?${qs}` : "/search");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasCriteria) return;
    goToSearchPage();
  };

  const toggleChip = (chip: string) => {
    const next = selectedChips.includes(chip)
      ? selectedChips.filter((c) => c !== chip)
      : [...selectedChips, chip];
    setSelectedChips(next);
  };

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className={`absolute inset-0 cursor-pointer border-0 bg-ink/[0.28] p-0 backdrop-blur-[6px] motion-reduce:animate-none ${
          closing ? "animate-back-out" : "animate-back-in"
        }`}
      />
      <div
        id="search-panel"
        role="dialog"
        aria-label="Search"
        className={`absolute inset-x-0 top-0 max-h-full overflow-y-auto bg-white text-ink motion-reduce:animate-none ${
          closing ? "animate-search-out" : "animate-search-in"
        }`}
      >
        <div className="mx-auto flex max-w-[1100px] flex-col gap-8 px-[clamp(20px,3vw,40px)] pb-14 pt-6">
          <div className="flex h-10 items-center justify-between">
            <span className="pl-[0.3em] text-[13px] tracking-[0.3em] text-ink-soft">
              THE PLATTERING CO.
            </span>
            <button
              type="button"
              onClick={onClose}
              className="link-grow flex cursor-pointer items-center gap-2.5 border-0 bg-transparent py-2.5 text-[13px]"
            >
              <CloseIcon />
              Close
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label
              className="flex animate-rise items-center gap-4 motion-reduce:animate-none"
              style={{ animationDelay: ".12s" }}
            >
              <SearchIcon size={22} />
              <span className="sr-only">Search</span>
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search for a collection, occasion, dish or dietary need"
                className="search-input h-16 min-w-0 flex-1 bg-transparent p-0 text-[clamp(20px,2.4vw,30px)] font-light text-ink"
              />
              {hasCriteria && (
                <button
                  type="submit"
                  className="h-10 shrink-0 cursor-pointer border border-ink bg-ink px-5 text-[13px] text-white transition-colors hover:bg-white hover:text-ink"
                >
                  View Results ({hits.length})
                </button>
              )}
              {hasCriteria && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSelectedChips([]);
                  }}
                  className="link-grow cursor-pointer border-0 bg-transparent py-2.5 text-[13px] text-mute"
                >
                  Clear
                </button>
              )}
            </label>

            {/* Quick Dietary Chips */}
            <div
              className="flex animate-rise flex-wrap items-center gap-2 motion-reduce:animate-none"
              style={{ animationDelay: ".16s" }}
            >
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
                    className={`h-8 cursor-pointer border px-3.5 text-[12px] transition-colors duration-[200ms] ${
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
          </form>

          {/* Trending Searches: clicking opens /search?q=... directly */}
          {!hasCriteria ? (
            <div
              className="flex animate-rise flex-col gap-4 motion-reduce:animate-none"
              style={{ animationDelay: ".2s" }}
            >
              <span className="text-[11px] uppercase tracking-[0.14em] text-mute">
                Trending Searches
              </span>
              <div className="flex flex-wrap gap-2">
                {trendingSearches.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => goToSearchPage(t, selectedChips)}
                    className="h-10 cursor-pointer border border-ink bg-white px-5 text-[13px] text-ink transition-colors duration-[250ms] hover:bg-ink hover:text-white"
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* Quick Preview + Direct Link to Full Search Page */
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span role="status" className="text-[11px] uppercase tracking-[0.14em] text-mute">
                  Top matches ({hits.length} total)
                </span>
                <button
                  type="button"
                  onClick={() => goToSearchPage()}
                  className="cursor-pointer border-0 bg-transparent text-[12px] font-medium text-ink underline"
                >
                  Open full results page →
                </button>
              </div>
              <div className="flex flex-col">
                {hits.slice(0, 4).map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={onClose}
                    className="flex items-baseline justify-between gap-4 border-b border-line-faint py-3.5 text-ink no-underline transition-[padding] duration-300 hover:pl-1.5"
                  >
                    <span className="text-[16px]">{item.title}</span>
                    <span className="text-xs text-mute">{item.category}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}