// components/delivery-summary/DeliveryCatalogClient.tsx
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type {
  DeliveryCategorySection,
  BlackoutDateRule,
} from "@/lib/wixStores";
import {
  getSavedDeliverySchedule,
  saveDeliverySchedule,
} from "@/lib/deliverySchedule";
import WheelTimePicker from "@/components/ui/WheelTimePicker";
import AddToCartButton from "./AddToCartButton";
import DeliveryOrderSummary from "./DeliveryOrderSummary";
import { useDeliveryCart } from "@/context/DeliveryCartContext";
import { BinIcon } from "@/components/ui/Icons";

const FORMAT_OPTIONS = [
  "Everything",
  "Individually packed",
  "To Share",
] as const;

const DIETARY_OPTIONS = [
  "Vegetarian",
  "No beef",
  "Glutten-free",
  "Nut-free",
] as const;

const COURSE_OPTIONS = [
  "Mains",
  "Sides",
  "Boards and bites",
  "Breakfast",
  "Sweet",
  "Drinks",
] as const;

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function DeliveryCatalogClient({
  sections,
  blackoutDates = [],
}: {
  sections: DeliveryCategorySection[];
  blackoutDates?: BlackoutDateRule[];
}) {
  // Schedule state
  const [deliveryDate, setDeliveryDate] = useState<string>("");
  const [deliveryTime, setDeliveryTime] = useState<string>("12:00");
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  // Filter state
  const [selectedFormat, setSelectedFormat] = useState<string>("Everything");
  const [selectedDietary, setSelectedDietary] = useState<string[]>([]);
  const [selectedCourses, setSelectedCourses] = useState<string[]>([]);
  const [openFilterMenu, setOpenFilterMenu] = useState<
    "format" | "dietary" | "course" | null
  >(null);
  const filtersRef = useRef<HTMLDivElement | null>(null);
  const { 
    items: cartItems,
    addItem,
    updateQuantity,
    stepUpQuantity,
    stepDownQuantity,
    removeItem,
  } = useDeliveryCart();
  

  useEffect(() => {
    const saved = getSavedDeliverySchedule();
    setDeliveryDate(saved.deliveryDate);
    setDeliveryTime(saved.deliveryTime || "12:00");
  }, []);

  // Close popovers on outside click
  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsDatePickerOpen(false);
      }
      if (
        filtersRef.current &&
        !filtersRef.current.contains(e.target as Node)
      ) {
        setOpenFilterMenu(null);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const minSelectableDate = useMemo(() => {
    const sgTodayStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Singapore",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const [y, m, d] = sgTodayStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + 3)).toISOString().slice(0, 10);
  }, []);

  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  useEffect(() => {
    if (!deliveryDate) return;
    const [year, month] = deliveryDate.split("-").map(Number);
    if (year && month) setCalendarMonth(new Date(year, month - 1, 1));
  }, [deliveryDate]);

  const getGlobalBlackoutForDate = (date: string): BlackoutDateRule | null => {
    return (
      blackoutDates.find((rule) => {
        const start = rule.startDate;
        const end = rule.endDate || rule.startDate;
        if (!start || date < start || date > end) return false;
        return !Array.isArray(rule.categoryIds) || rule.categoryIds.length === 0;
      }) || null
    );
  };

  const getCategoryBlackoutForDate = (
    date: string,
    section: DeliveryCategorySection
  ): BlackoutDateRule | null => {
    return (
      blackoutDates.find((rule) => {
        const start = rule.startDate;
        const end = rule.endDate || rule.startDate;
        if (!start || date < start || date > end) return false;
        if (!Array.isArray(rule.categoryIds) || rule.categoryIds.length === 0) {
          return true;
        }
        return rule.categoryIds.some(
          (id) =>
            id === section.id ||
            id.toLowerCase() === section.slug.toLowerCase()
        );
      }) || null
    );
  };

  const isPastDate = Boolean(deliveryDate && deliveryDate < minSelectableDate);
  const activeGlobalBlackout = useMemo(() => {
    return deliveryDate ? getGlobalBlackoutForDate(deliveryDate) : null;
  }, [deliveryDate, blackoutDates]);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const leadingDays = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    return [
      ...Array.from<number>({ length: leadingDays }).fill(0),
      ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
    ];
  }, [calendarMonth]);

  // Helper to check if a product matches a chosen filter label (handles spelling variants like gluten-free)
  const itemMatchesTag = (tags: string[], label: string): boolean => {
    const normalized = label.toLowerCase();
    if (normalized === "glutten-free") {
      return tags.includes("glutten-free") || tags.includes("gluten-free");
    }
    return tags.includes(normalized);
  };

  // Filter sections by blackout date AND Format / Dietary / Course tags
  const { visibleSections, hiddenCategoryNames } = useMemo(() => {
    const hiddenCats: string[] = [];

    const filtered = sections
      .filter((section) => {
        if (!deliveryDate) return true;
        const blackout = getCategoryBlackoutForDate(deliveryDate, section);
        if (blackout) hiddenCats.push(section.name);
        return !blackout;
      })
      .map((section) => {
        const matchingItems = section.items.filter((item) => {
          const tags = item.tags || [];

          // 1. Format filter (single choice; "Everything" matches all)
          if (
            selectedFormat !== "Everything" &&
            !itemMatchesTag(tags, selectedFormat)
          ) {
            return false;
          }

          // 2. Dietary filter (item must satisfy ALL chosen dietary restrictions)
          if (selectedDietary.length > 0) {
            const matchesAllDietary = selectedDietary.every((diet) =>
              itemMatchesTag(tags, diet)
            );
            if (!matchesAllDietary) return false;
          }

          // 3. Course filter (item must match AT LEAST ONE chosen course)
          if (selectedCourses.length > 0) {
            const matchesCourse = selectedCourses.some((course) =>
              itemMatchesTag(tags, course)
            );
            if (!matchesCourse) return false;
          }

          return true;
        });

        return { ...section, items: matchingItems };
      })
      .filter((section) => section.items.length > 0);

    return { visibleSections: filtered, hiddenCategoryNames: hiddenCats };
  }, [
    sections,
    deliveryDate,
    blackoutDates,
    selectedFormat,
    selectedDietary,
    selectedCourses,
  ]);

  function handleSelectDate(nextDate: string) {
    setDeliveryDate(nextDate);
    saveDeliverySchedule({ deliveryDate: nextDate, deliveryTime });
  }

  function handleSelectTime(nextTime: string) {
    setDeliveryTime(nextTime);
    saveDeliverySchedule({ deliveryDate, deliveryTime: nextTime });
  }

  function toggleMultiFilter(
    value: string,
    current: string[],
    setter: (next: string[]) => void
  ) {
    if (current.includes(value)) {
      setter(current.filter((v) => v !== value));
    } else {
      setter([...current, value]);
    }
  }

  // Active filter chips shown below the filter bar
  const activeFilterChips: {
    group: "format" | "dietary" | "course";
    label: string;
  }[] = [
    ...(selectedFormat !== "Everything"
      ? [{ group: "format" as const, label: selectedFormat }]
      : []),
    ...selectedDietary.map((label) => ({
      group: "dietary" as const,
      label,
    })),
    ...selectedCourses.map((label) => ({
      group: "course" as const,
      label,
    })),
  ];

  function removeFilterChip(chip: {
    group: "format" | "dietary" | "course";
    label: string;
  }) {
    if (chip.group === "format") {
      setSelectedFormat("Everything");
    } else if (chip.group === "dietary") {
      setSelectedDietary((prev) => prev.filter((v) => v !== chip.label));
    } else {
      setSelectedCourses((prev) => prev.filter((v) => v !== chip.label));
    }
  }

  function clearAllFilters() {
    setSelectedFormat("Everything");
    setSelectedDietary([]);
    setSelectedCourses([]);
  }

  return (
    <>
      {/* Top Bar: Delivery Date & Time (Left) + Format / Dietary / Course Filters (Far Right) */}
      <div className="mb-10 rounded-2xl border border-gray-200 bg-gray-50 p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          {/* Left Side: Date & Time Side by Side */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            {/* Delivery Date Picker */}
            <div ref={pickerRef} className="w-full sm:w-52">
              <label className="block text-sm font-medium text-gray-700">
                Delivery Date *
              </label>
              <div className="relative mt-1">
                <input
                  type="text"
                  readOnly
                  placeholder="Select date"
                  value={
                    deliveryDate
                      ? new Date(`${deliveryDate}T00:00:00`).toLocaleDateString()
                      : ""
                  }
                  onFocus={() => setIsDatePickerOpen(true)}
                  onClick={() => setIsDatePickerOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setIsDatePickerOpen(false);
                  }}
                  aria-haspopup="dialog"
                  aria-expanded={isDatePickerOpen}
                  aria-controls="delivery-date-picker"
                  className={`w-full rounded-lg border bg-white px-3 py-2 font-semibold ${
                    isPastDate || activeGlobalBlackout
                      ? "border-red-500 text-red-700"
                      : "border-gray-300"
                  } pr-10`}
                />
                <button
                  type="button"
                  aria-label="Open calendar"
                  aria-haspopup="dialog"
                  aria-expanded={isDatePickerOpen}
                  aria-controls="delivery-date-picker"
                  onClick={() => setIsDatePickerOpen(true)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-500 hover:text-gray-800"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="h-5 w-5"
                  >
                    <rect x="3.5" y="5" width="17" height="16" rx="2" />
                    <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17" />
                  </svg>
                </button>

                {isDatePickerOpen && (
                  <div
                    id="delivery-date-picker"
                    role="dialog"
                    aria-label="Choose delivery date"
                    className="absolute left-0 top-full z-30 mt-1 w-72 rounded-lg border border-gray-300 bg-white p-3 shadow-lg"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <button
                        type="button"
                        aria-label="Previous month"
                        disabled={
                          calendarMonth.getFullYear() ===
                            Number(minSelectableDate.slice(0, 4)) &&
                          calendarMonth.getMonth() ===
                            Number(minSelectableDate.slice(5, 7)) - 1
                        }
                        onClick={() =>
                          setCalendarMonth(
                            (month) =>
                              new Date(
                                month.getFullYear(),
                                month.getMonth() - 1,
                                1
                              )
                          )
                        }
                        className="rounded px-2 py-1 text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        ‹
                      </button>
                      <span className="text-sm font-semibold text-gray-900">
                        {calendarMonth.toLocaleDateString(undefined, {
                          month: "long",
                          year: "numeric",
                        })}
                      </span>
                      <button
                        type="button"
                        aria-label="Next month"
                        onClick={() =>
                          setCalendarMonth(
                            (month) =>
                              new Date(
                                month.getFullYear(),
                                month.getMonth() + 1,
                                1
                              )
                          )
                        }
                        className="rounded px-2 py-1 text-gray-700 hover:bg-gray-100"
                      >
                        ›
                      </button>
                    </div>

                    <div className="grid grid-cols-7 text-center text-xs text-gray-500">
                      {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(
                        (weekday) => (
                          <span key={weekday} className="py-1 font-medium">
                            {weekday}
                          </span>
                        )
                      )}
                      {calendarDays.map((day, index) => {
                        if (day === 0) {
                          return <span key={`empty-${index}`} />;
                        }

                        const date = formatLocalDate(
                          new Date(
                            calendarMonth.getFullYear(),
                            calendarMonth.getMonth(),
                            day
                          )
                        );
                        const globalBlackout = getGlobalBlackoutForDate(date);
                        const disabled =
                          date < minSelectableDate || Boolean(globalBlackout);

                        return (
                          <button
                            key={date}
                            type="button"
                            disabled={disabled}
                            aria-label={`${date}${globalBlackout ? ", unavailable" : ""}`}
                            aria-pressed={deliveryDate === date}
                            title={
                              globalBlackout?.reason ||
                              (date < minSelectableDate
                                ? "Requires at least 3 days advance notice"
                                : undefined)
                            }
                            onClick={() => {
                              handleSelectDate(date);
                              setIsDatePickerOpen(false);
                            }}
                            className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm ${
                              deliveryDate === date
                                ? "bg-black font-semibold text-white"
                                : disabled
                                ? "cursor-not-allowed text-gray-300 line-through"
                                : "text-gray-800 hover:bg-gray-100"
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Delivery Time Side by Side */}
            <div className="w-full sm:w-44">
              <label className="block text-sm font-medium text-gray-700">
                Delivery Time
              </label>
              <WheelTimePicker
                value={deliveryTime}
                onChange={handleSelectTime}
                minTime="08:00"
                maxTime="20:00"
              />
            </div>
          </div>

          {/* Far Right: Format, Dietary, and Course Filter Dropdowns */}
          <div
            ref={filtersRef}
            className="flex flex-wrap items-center gap-2 lg:justify-end"
          >
            {/* 1. Format Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenFilterMenu((prev) =>
                    prev === "format" ? null : "format"
                  )
                }
                className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                  selectedFormat !== "Everything"
                    ? "border-black bg-black text-white"
                    : "border-gray-300 bg-white text-gray-800 hover:border-black"
                }`}
              >
                <span>
                  Format{selectedFormat !== "Everything" ? `: ${selectedFormat}` : ""}
                </span>
                <span className="text-xs">▾</span>
              </button>

              {openFilterMenu === "format" && (
                <div className="absolute right-0 top-full z-30 mt-1.5 w-52 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg">
                  {FORMAT_OPTIONS.map((opt) => {
                    const active = selectedFormat === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setSelectedFormat(opt);
                          setOpenFilterMenu(null);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                          active
                            ? "bg-gray-100 font-semibold text-black"
                            : "text-gray-700 hover:bg-gray-50"
                        }`}
                      >
                        <span>{opt}</span>
                        {active && <span>✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Dietary Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenFilterMenu((prev) =>
                    prev === "dietary" ? null : "dietary"
                  )
                }
                className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                  selectedDietary.length > 0
                    ? "border-black bg-black text-white"
                    : "border-gray-300 bg-white text-gray-800 hover:border-black"
                }`}
              >
                <span>
                  Dietary
                  {selectedDietary.length > 0
                    ? ` (${selectedDietary.length})`
                    : ""}
                </span>
                <span className="text-xs">▾</span>
              </button>

              {openFilterMenu === "dietary" && (
                <div className="absolute right-0 top-full z-30 mt-1.5 w-52 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg">
                  {DIETARY_OPTIONS.map((opt) => {
                    const checked = selectedDietary.includes(opt);
                    return (
                      <label
                        key={opt}
                        className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            toggleMultiFilter(
                              opt,
                              selectedDietary,
                              setSelectedDietary
                            )
                          }
                          className="h-4 w-4 rounded border-gray-300 accent-black"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. Course Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenFilterMenu((prev) =>
                    prev === "course" ? null : "course"
                  )
                }
                className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                  selectedCourses.length > 0
                    ? "border-black bg-black text-white"
                    : "border-gray-300 bg-white text-gray-800 hover:border-black"
                }`}
              >
                <span>
                  Course
                  {selectedCourses.length > 0
                    ? ` (${selectedCourses.length})`
                    : ""}
                </span>
                <span className="text-xs">▾</span>
              </button>

              {openFilterMenu === "course" && (
                <div className="absolute right-0 top-full z-30 mt-1.5 w-56 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg">
                  {COURSE_OPTIONS.map((opt) => {
                    const checked = selectedCourses.includes(opt);
                    return (
                      <label
                        key={opt}
                        className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            toggleMultiFilter(
                              opt,
                              selectedCourses,
                              setSelectedCourses
                            )
                          }
                          className="h-4 w-4 rounded border-gray-300 accent-black"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Selected Filter Pills Row (shown below the filter bar when active) */}
        {activeFilterChips.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3">
            <span className="text-xs font-medium text-gray-500">
              Active filters:
            </span>
            {activeFilterChips.map((chip) => (
              <button
                key={`${chip.group}-${chip.label}`}
                type="button"
                onClick={() => removeFilterChip(chip)}
                className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 bg-white px-3 py-1 text-xs font-medium text-gray-800 transition hover:border-black"
              >
                <span>{chip.label}</span>
                <span aria-hidden="true" className="text-gray-400 hover:text-black">
                  ×
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={clearAllFilters}
              className="ml-1 text-xs font-semibold text-gray-600 underline hover:text-black"
            >
              Clear all
            </button>
          </div>
        )}

        {/* Date Validation & Blackout Messages */}
        {isPastDate && (
          <p className="mt-2 text-xs text-red-600">
            Requires at least 3 days advance notice.
          </p>
        )}
        {!isPastDate && activeGlobalBlackout && (
          <p className="mt-2 text-xs text-red-600">
            {activeGlobalBlackout.reason || "Closed on the selected date."}
          </p>
        )}
        {!isPastDate &&
          !activeGlobalBlackout &&
          hiddenCategoryNames.length > 0 && (
            <p className="mt-2 text-xs font-medium text-amber-800">
              Unavailable on{" "}
              <span className="font-semibold">
                {new Date(`${deliveryDate}T00:00:00`).toLocaleDateString()}
              </span>{" "}
              and hidden: {hiddenCategoryNames.join(", ")}.
            </p>
          )}
      </div>

      {/* Two-Column Content */}
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
        {/* Left Column: Filtered Delivery Menu Rows */}
        <div className="lg:col-span-8">
          {visibleSections.length === 0 ? (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-6 text-sm text-gray-600">
              <p>
                {activeFilterChips.length > 0
                  ? "No items match your selected filters."
                  : deliveryDate
                  ? "No delivery categories are available for the selected date. Try choosing another date above."
                  : 'No delivery items found. Make sure your Wix Store collections start with "[Delivery]" and contain active products.'}
              </p>
              {activeFilterChips.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-3 rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white hover:bg-gray-800"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-14">
              {visibleSections.map((section) => (
                <section key={section.id} id={section.slug}>
                  <div className="mb-5 flex items-baseline justify-between border-b border-gray-200 pb-3">
                    <h2 className="text-2xl font-semibold text-gray-900">
                      {section.name}
                    </h2>
                    <span className="text-xs font-medium uppercase tracking-wider text-gray-500">
                      {section.items.length}{" "}
                      {section.items.length === 1 ? "item" : "items"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {section.items.map((item) => {
                      const defaultOpt = item.options?.[0];
                      const effectiveProductId = defaultOpt
                        ? `${item.id}__${defaultOpt.id}`
                        : item.id;
                      const effectiveName = defaultOpt
                        ? `${item.name} (${defaultOpt.label})`
                        : item.name;
                      const effectivePrice = defaultOpt ? defaultOpt.price : item.price;
                      const effectiveFormattedPrice = defaultOpt
                        ? defaultOpt.formattedPrice
                        : item.formattedPrice;
                      const effectiveImageUrl = defaultOpt?.images?.[0] || item.imageUrl;
                      const effectiveInStock = defaultOpt
                        ? defaultOpt.inStock ?? item.inStock
                        : item.inStock;

                      // Match either exact default option OR any variant of this product added from the detail page
                      const matchingEntries = cartItems.filter(
                        (i) => i.productId === item.id || i.productId.startsWith(`${item.id}__`)
                      );
                      const selectedQty = matchingEntries.reduce((sum, i) => sum + i.quantity, 0);
                      const isSelected = selectedQty > 0;
                      // Target the active entry in cart (or default option ID) for +/- and remove buttons
                      const targetCartProductId =
                        matchingEntries[0]?.productId || effectiveProductId;

                      const itemMinQty = Math.max(1, item.minOrderQty || 1);
                      const itemStep = Math.max(1, item.qtyStep || 1);

                      return (
                        <div
                          key={item.id}
                          className={`group relative flex flex-col overflow-hidden rounded-xl border bg-white transition ${
                            isSelected
                              ? "border-black ring-1 ring-black shadow-sm"
                              : "border-gray-200 hover:border-gray-400 hover:shadow-md"
                          }`}
                        >
                          <div className="relative aspect-[4/3] w-full overflow-hidden bg-gray-100">
                            {/* Selected Tag Badge */}
                            {isSelected && (
                              <div className="p-2 absolute flex flex-col justify-between h-full w-full z-20">
                                <span className="z-10 gap-1 rounded-full bg-black px-2.5 py-1 text-[11px] font-semibold text-white shadow item-start w-max">
                                  ✓ Selected ({selectedQty})
                                </span>
                                <div className="w-full opacity-100 transition duration-200 sm:translate-y-2 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100">
                                  <Link
                                      href={`/delivery/${item.slug}`}
                                      className="rounded-lg bg-black/90 px-3 py-2 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black z-10 w-full block text-center mb-2"
                                    >
                                      Details
                                  </Link>
                                  <button
                                    type="button"
                                    aria-label={`Increase quantity of ${item.name}`}
                                    onClick={() =>
                                      addItem(
                                        {
                                          productId: targetCartProductId,
                                          optionLabel: matchingEntries[0]?.optionLabel ?? defaultOpt?.label,
                                          choices: matchingEntries[0]?.choices ?? defaultOpt?.choices,
                                          name: matchingEntries[0]?.name ?? effectiveName,
                                          price: matchingEntries[0]?.price ?? effectivePrice,
                                          formattedPrice:
                                            matchingEntries[0]?.formattedPrice ?? effectiveFormattedPrice,
                                          imageUrl: matchingEntries[0]?.imageUrl ?? effectiveImageUrl,
                                          slug: item.slug,
                                          sku: item.sku,
                                          minOrderQty: itemMinQty,
                                          qtyStep: itemStep,
                                        },
                                        itemStep
                                      )
                                    }
                                    className="rounded-lg bg-black/90 px-3 py-2 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black z-10 w-full"
                                  >
                                    {itemStep > 1 ? `Add +${itemStep} More` : "Add Another"}
                                  </button>
                                </div>
                              </div>
                            )}
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-xs text-gray-400">
                                No Image
                              </div>
                            )}
                            {/* <Link
                              href={`/delivery/${item.slug}`}
                              className="block h-full w-full"
                            >
                              
                            </Link> */}

                            {/* Hover Actions (shown when not yet selected) */}
                            {!isSelected && (
                              <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 p-3 opacity-100 transition duration-200 sm:translate-y-2 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 flex-col">
                                <Link
                                  href={`/delivery/${item.slug}`}
                                  className="rounded-lg bg-black/90 px-3 py-2 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black w-full text-center block"
                                >
                                  Details
                                </Link>
                                <AddToCartButton
                                  productId={effectiveProductId}
                                  optionLabel={defaultOpt?.label}
                                  choices={defaultOpt?.choices}
                                  name={effectiveName}
                                  price={effectivePrice}
                                  formattedPrice={effectiveFormattedPrice}
                                  minOrderQty={item.minOrderQty}
                                  qtyStep={item.qtyStep}
                                  imageUrl={effectiveImageUrl}
                                  slug={item.slug}
                                  sku={item.sku}
                                  inStock={effectiveInStock}
                                  label={
                                    (item.minOrderQty || 1) > 1
                                      ? `Quick Add (${item.minOrderQty})`
                                      : "Quick Add"
                                  }
                                  className="flex-1 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-gray-900 shadow hover:bg-gray-100 disabled:bg-gray-300 disabled:text-gray-500 w-full"
                                />
                              </div>
                            )}
                          </div>

                          <div className="flex flex-1 flex-col justify-between p-4">
                            <div>
                              <Link
                                href={`/delivery/${item.slug}`}
                                className="font-medium text-gray-900 hover:underline"
                              >
                                {item.name}
                              </Link>
                              {item.sku && (
                                <p className="mt-0.5 text-xs text-gray-400">
                                  SKU: {item.sku}
                                </p>
                              )}
                              {(itemMinQty > 1 || itemStep > 1) && (
                                <p className="mt-1 text-xs font-medium text-amber-700">
                                  {itemMinQty > 1 ? `Min. ${itemMinQty}` : ""}
                                  {itemMinQty > 1 && itemStep > 1 ? " • " : ""}
                                  {itemStep > 1 ? `Step of ${itemStep}` : ""}
                                </p>
                              )}
                            </div>

                            <div className="mt-4">
                              <div className="flex items-center justify-between">
                                <span className="text-base font-semibold text-gray-900">
                                  {effectiveFormattedPrice}
                                </span>

                                {!isSelected && (
                                  <Link
                                    href={`/delivery/${item.slug}`}
                                    className="text-xs font-medium text-gray-600 hover:text-gray-900"
                                  >
                                    View details →
                                  </Link>
                                )}
                              </div>

                              {/* Bottom Action Row when Selected: [ - | qty | + ] on left, Bin icon on far right */}
                                {isSelected && (
                                  <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3">
                                    <div className="inline-flex items-center rounded-lg border border-black bg-gray-50">
                                      <button
                                        type="button"
                                        aria-label={`Decrease quantity of ${item.name}`}
                                        disabled={selectedQty <= itemMinQty}
                                        onClick={() => stepDownQuantity(targetCartProductId)}
                                        className="flex h-8 w-8 cursor-pointer items-center justify-center text-sm font-bold text-gray-800 hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40"
                                      >
                                        −
                                      </button>

                                      <input
                                        type="number"
                                        min={itemMinQty}
                                        step={itemStep}
                                        aria-label={`Quantity of ${item.name}`}
                                        value={selectedQty}
                                        onChange={(e) => {
                                          const parsed = parseInt(e.target.value, 10);
                                          if (!Number.isNaN(parsed) && parsed >= 1) {
                                            updateQuantity(targetCartProductId, parsed);
                                          }
                                        }}
                                        className="h-8 w-11 border-x border-gray-300 bg-white text-center text-xs font-bold text-gray-900 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                      />

                                      <button
                                        type="button"
                                        aria-label={`Increase quantity of ${item.name}`}
                                        onClick={() => stepUpQuantity(targetCartProductId)}
                                        className="flex h-8 w-8 cursor-pointer items-center justify-center text-sm font-bold text-gray-800 hover:bg-gray-200"
                                      >
                                        +
                                      </button>
                                    </div>

                                    {/* Trash / Bin Icon Button on Far Right */}
                                    <button
                                      type="button"
                                      aria-label={`Remove ${item.name} from cart`}
                                      title="Remove from cart"
                                      onClick={() => removeItem(targetCartProductId)}
                                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-gray-200 text-gray-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                    >
                                      <BinIcon size={16} />
                                    </button>
                                  </div>
                                )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Sticky Order Summary */}
        <div className="lg:col-span-4">
          <DeliveryOrderSummary />
        </div>
      </div>
    </>
  );
}