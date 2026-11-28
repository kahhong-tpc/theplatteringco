"use client";

import { useState, useEffect, useRef } from "react";

interface WheelTimePickerProps {
  value: string; // "HH:MM" (24-hour, e.g. "12:00")
  onChange: (newTime: string) => void;
  minTime?: string; // e.g. "08:00"
  maxTime?: string; // e.g. "19:00"
}

const ITEM_HEIGHT = 36; // px per wheel row

function parse24To12(hhmm: string): {
  hour12: number;
  minute: "00" | "30";
  period: "AM" | "PM";
} {
  const [hStr, mStr] = (hhmm || "12:00").split(":");
  const h24 = Math.min(19, Math.max(8, Number(hStr) || 12));
  const minute: "00" | "30" = Number(mStr) >= 30 && h24 < 19 ? "30" : "00";
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute, period };
}

function format12To24(
  hour12: number,
  minute: "00" | "30",
  period: "AM" | "PM"
): string {
  let h24 = hour12 % 12;
  if (period === "PM") h24 += 12;
  const clampedMinute = h24 === 19 ? "00" : minute;
  return `${String(h24).padStart(2, "0")}:${clampedMinute}`;
}

function formatDisplayLabel(hhmm: string): string {
  const { hour12, minute, period } = parse24To12(hhmm);
  return `${hour12}:${minute} ${period}`;
}

function WheelColumn<T extends string | number>({
  options,
  selected,
  onSelect,
  ariaLabel,
}: {
  options: T[];
  selected: T;
  onSelect: (val: T) => void;
  ariaLabel: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync scroll position whenever selected or options list changes
  useEffect(() => {
    const idx = options.indexOf(selected);
    if (idx >= 0 && listRef.current) {
      listRef.current.scrollTo({
        top: idx * ITEM_HEIGHT,
        behavior: "smooth",
      });
    }
  }, [selected, options]);

  const handleScroll = () => {
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      if (!listRef.current) return;
      const idx = Math.round(listRef.current.scrollTop / ITEM_HEIGHT);
      const clampedIdx = Math.min(options.length - 1, Math.max(0, idx));
      const nextVal = options[clampedIdx];
      if (nextVal !== undefined && nextVal !== selected) {
        onSelect(nextVal);
      }
    }, 80);
  };

  return (
    <div className="relative h-[108px] flex-1 overflow-hidden">
      {/* Center selection highlight bar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-1 top-[36px] h-[36px] rounded-md bg-gray-100"
      />

      <div
        ref={listRef}
        role="listbox"
        aria-label={ariaLabel}
        onScroll={handleScroll}
        className="relative z-10 h-full snap-y snap-mandatory overflow-y-scroll py-[36px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {options.map((opt) => {
          const isSelected = opt === selected;
          return (
            <button
              key={String(opt)}
              type="button"
              role="option"
              aria-selected={isSelected}
              onClick={() => onSelect(opt)}
              className={`flex h-[36px] w-full snap-center items-center justify-center text-sm transition ${
                isSelected
                  ? "font-bold text-black"
                  : "font-normal text-gray-400 hover:text-gray-600"
              }`}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function WheelTimePicker({
  value,
  onChange,
  maxTime = "19:00",
}: WheelTimePickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { hour12, minute, period } = parse24To12(value);

  const hourOptions =
    period === "AM" ? [8, 9, 10, 11] : [12, 1, 2, 3, 4, 5, 6, 7];

  // Lock 7:30 PM if maxTime is 19:00
  const isAtMaxHour = period === "PM" && hour12 === 7 && maxTime === "19:00";
  const minuteOptions: Array<"00" | "30"> = isAtMaxHour
    ? ["00"]
    : ["00", "30"];

  const periodOptions: Array<"AM" | "PM"> = ["AM", "PM"];

  // Close popover on outside click
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const handleHourChange = (nextHour: number) => {
    const nextMin =
      period === "PM" && nextHour === 7 && maxTime === "19:00" ? "00" : minute;
    onChange(format12To24(nextHour, nextMin, period));
  };

  const handleMinuteChange = (nextMin: "00" | "30") => {
    onChange(format12To24(hour12, nextMin, period));
  };

  const handlePeriodChange = (nextPeriod: "AM" | "PM") => {
    const allowedHours =
      nextPeriod === "AM" ? [8, 9, 10, 11] : [12, 1, 2, 3, 4, 5, 6, 7];
    const nextHour = allowedHours.includes(hour12) ? hour12 : allowedHours[0];
    const nextMin =
      nextPeriod === "PM" && nextHour === 7 && maxTime === "19:00"
        ? "00"
        : minute;
    onChange(format12To24(nextHour, nextMin, nextPeriod));
  };

  return (
    <div ref={containerRef} className="relative mt-1">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg border border-gray-300 bg-white px-3 py-2 text-left font-semibold text-gray-900 hover:border-gray-400"
      >
        <span>{formatDisplayLabel(value)}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="h-4 w-4 text-gray-500"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Select start time"
          className="absolute right-0 top-full z-30 mt-1 w-56 rounded-xl border border-gray-300 bg-white p-3 shadow-lg"
        >
          <div className="mb-1.5 flex justify-between px-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
            <span className="flex-1 text-center">Hr</span>
            <span className="flex-1 text-center">Min</span>
            <span className="flex-1 text-center">AM/PM</span>
          </div>

          <div className="flex items-center divide-x divide-gray-100 rounded-lg border border-gray-200">
            <WheelColumn
              ariaLabel="Hour"
              options={hourOptions}
              selected={hour12}
              onSelect={handleHourChange}
            />
            <WheelColumn
              ariaLabel="Minute"
              options={minuteOptions}
              selected={isAtMaxHour ? "00" : minute}
              onSelect={handleMinuteChange}
            />
            <WheelColumn
              ariaLabel="AM or PM"
              options={periodOptions}
              selected={period}
              onSelect={handlePeriodChange}
            />
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="mt-2.5 w-full rounded-lg bg-black py-1.5 text-xs font-semibold text-white hover:bg-gray-800"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}