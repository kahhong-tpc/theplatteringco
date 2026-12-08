// /components/products/CateringBuilder.tsx
"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { wixClient } from "@/lib/wixClient";
import { TierRule, PresentationOption } from "@/lib/catering";
import Step2AddOns, { SelectedAddOn } from "@/components/addon/addon";
import type { AddOnGroupItem } from "@/lib/wix-addon";
import { useAuth } from "@/context/AuthContext";
import { MenuSection } from "@/lib/catering";
import WheelTimePicker from "@/components/ui/WheelTimePicker";
import { getLocationSurcharge } from "@/lib/locationSurcharge";
import { loginWithWixHostedAuth } from "@/lib/wix-auth";

export interface Dish {
  _id: string;
  data?: {
    title?: string;
    category?: string;
    description?: string;
  };
  title?: string;
  category?: string;
  description?: string;
  image?: string;
}

export interface AddOnProduct {
  _id: string;
  name: string;
  description?: string;
  price: number;
  formattedPrice: string;
}

export interface BlackoutDateRule {
  _id: string;
  startDate: string; // "YYYY-MM-DD"
  endDate?: string;  // "YYYY-MM-DD"
  categoryIds?: string[];
  reason?: string;
}

const DEFAULT_RULE: TierRule = {
  limitProduct: 0,
  beverages: 0,
  minPax: 20,
  maxPax: 300,
  startTime: "08:00",
  endTime: "19:00",
  sortOrder: 999,
  paxInterval: 5,
  title: "Product",
  sections: [],
};

const STORAGE_KEY = "catering_guest_draft";
const WIX_STORES_APP_ID = "215238eb-22a5-4c36-9e7b-e7c08025e04e";


function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function stripCmsTag(text?: string): string {
  if (!text) return "";
  return text.replace(/\s*\{[^}]*\}\s*/g, " ").trim();
}

function resolveWixImageUrl(rawImage: unknown): string {
  if (!rawImage) return "";

  const src =
    typeof rawImage === "string"
      ? rawImage
      : typeof rawImage === "object" && rawImage !== null
      ? (rawImage as { src?: string; url?: string }).src ||
        (rawImage as { src?: string; url?: string }).url ||
        ""
      : "";

  if (!src) return "";
  if (src.startsWith("http://") || src.startsWith("https://")) return src;

  // Convert "wix:image://v1/abc123~mv2.jpg/filename.jpg#originWidth=..."
  // into "https://static.wixstatic.com/media/abc123~mv2.jpg"
  const match = src.match(/^wix:image:\/\/v1\/([^/#]+)/);
  if (match?.[1]) {
    return `https://static.wixstatic.com/media/${match[1]}`;
  }

  return "";
}

export default function CateringBuilder({
  tiers,
  dishes,
  tierRules = {},
  presentations = [],
  addOns = [],
  addOnGroups = [],
  categorySlug,
  categoryImageUrl,
  drinkMenus = {},
  blackoutDates = [],
  rulesByProductId = {},
}: {
  tiers: any[];
  dishes: Dish[];
  tierRules?: Record<string, TierRule>;
  presentations?: PresentationOption[];
  addOns?: AddOnProduct[];
  addOnGroups?: AddOnGroupItem[];
  categorySlug?: string;
  categoryImageUrl?: string;
  drinkMenus?: Record<string, string[]>;
  blackoutDates?: BlackoutDateRule[];
  rulesByProductId?: Record<string, TierRule>;
}) {
  //Delivery and Teardown Price
  const DELIVERY_TEARDOWN_FEE = 90;

  // Match Store Product name against CMS title (longest-first prevents partial collisions)
  const getRuleForTier = (tier: any): TierRule => {
    if (!tier) return DEFAULT_RULE;

    // 1. Primary: exact Wix Store Product ID via `products` Multi-Reference
    if (tier._id && rulesByProductId[tier._id]) {
      return rulesByProductId[tier._id];
    }

    // 2. Fallback: existing productName / title match for unlinked rows
    const productName = (tier.name || "").toLowerCase();
    const matchedKey = Object.keys(tierRules)
      .sort((a, b) => b.length - a.length)
      .find((title) => productName.includes(title.toLowerCase()));

    return matchedKey ? tierRules[matchedKey] : DEFAULT_RULE;
  };

  // Calculate dynamic presentation fee based on guest count brackets
  const getPresentationPrice = (
    pres: PresentationOption | undefined,
    guestCount: number
  ): number => {
    if (!pres || !pres.priceTiers || pres.priceTiers.length === 0) return 0;

    const matchedBracket = pres.priceTiers.find(
      (bracket) => guestCount <= bracket.maxPax
    );
    return matchedBracket
      ? matchedBracket.price
      : pres.priceTiers[pres.priceTiers.length - 1].price;
  };

  // 4-Step Wizard State (1 = Menu, 2 = Presentation & Add-Ons, 3 = Address & Payment, 4 = Confirmation)
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [confirmedCheckoutId, setConfirmedCheckoutId] = useState<string | null>(
    null
  );

  // Step 1 State: Package, Items, Pax & Event Date/Time
  const [selectedTier, setSelectedTier] = useState(tiers[0]);
  const [pax, setPax] = useState<number>(() => getRuleForTier(tiers[0]).minPax);
  const [eventDate, setEventDate] = useState<string>("");
  const [eventTime, setEventTime] = useState<string>("12:00");
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [selectedBySection, setSelectedBySection] = useState<
    Record<string, string[]>
  >({});

  const toggleSectionItem = (
    sectionId: string,
    dishTitle: string,
    sectionLimit: number
  ) => {
    setSelectedBySection((prev) => {
      const current = prev[sectionId] || [];

      // 1. Always allow deselecting an already-picked item
      if (current.includes(dishTitle)) {
        return {
          ...prev,
          [sectionId]: current.filter((item) => item !== dishTitle),
        };
      }

      // 2. Enforce dedicated cap OR shared `rules.limitProduct` pool
      if (sectionLimit > 0) {
        if (current.length >= sectionLimit) return prev;
      } else if (pooledLimit > 0) {
        const currentPoolCount = pooledChoiceSections.reduce(
          (sum, sec) => sum + (prev[sec._id]?.length || 0),
          0
        );
        if (currentPoolCount >= pooledLimit) return prev;
      } else {
        return prev;
      }

      // 3. Add selection
      return {
        ...prev,
        [sectionId]: [...current, dishTitle],
      };
    });
  };

  // Step 2 State: Table Styling & Nested Add-Ons
  const [selectedPresentationId, setSelectedPresentationId] = useState<string>("");
  const [selectedAddOns, setSelectedAddOns] = useState<SelectedAddOn[]>([]);
  const [addOnQuantities, setAddOnQuantities] = useState<Record<string, number>>(
    {}
  );

  // Step 3 State: Delivery Address, Contact & Payment Mode
  //Group 1 - Delivery
  const [postalCode, setPostalCode] = useState<string>("");
  const [addressLine1, setAddressLine1] = useState<string>(""); // Street Address*
  const [buildingName, setBuildingName] = useState<string>(""); // Building
  const [unitNumber, setUnitNumber] = useState<string>("");     // Unit or room
  const [isYachtEvent, setIsYachtEvent] = useState<boolean>(false);
  const [hasLiftLanding, setHasLiftLanding] = useState<boolean>(true);
  const [stairFlights, setStairFlights] = useState<number>(1);

  // Group 2 - Site Contacts
  const [contact1Title, setContact1Title] = useState<string>("Mr");
  const [contactName, setContactName] = useState<string>("");   // Contact 1 Name*
  const [contactEmail, setContactEmail] = useState<string>(""); // Contact Email* (needed for Cart V2 & receipts)
  const [contact1CountryCode, setContact1CountryCode] = useState<string>("+65");
  const [contactPhone, setContactPhone] = useState<string>(""); // Contact 1 Mobile*

  const [contact2Title, setContact2Title] = useState<string>("Mr");
  const [contact2Name, setContact2Name] = useState<string>("");
  const [contact2CountryCode, setContact2CountryCode] = useState<string>("+65");
  const [contact2Phone, setContact2Phone] = useState<string>("");
  const [deliveryNotes, setDeliveryNotes] = useState<string>("");

  // Group 3 - Billing
  const [billingSameAsDelivery, setBillingSameAsDelivery] = useState<boolean>(true);
  const [billingContactTitle, setBillingContactTitle] = useState<string>("Mr");
  const [billingContactName, setBillingContactName] = useState<string>("");
  const [billingContactEmail, setBillingContactEmail] = useState<string>("");
  const [billingContactCountryCode, setBillingContactCountryCode] = useState<string>("+65");
  const [billingContactPhone, setBillingContactPhone] = useState<string>("");
  const [billingPostalCode, setBillingPostalCode] = useState<string>("");
  const [billingAddressLine1, setBillingAddressLine1] = useState<string>("");
  const [billingBuildingName, setBillingBuildingName] = useState<string>("");
  const [billingUnitNumber, setBillingUnitNumber] = useState<string>("");

  // Group 4 - Payment Method
  const [paymentMethod, setPaymentMethod] = useState<"card" | "paynow">("card");

  const [lookingUpPostal, setLookingUpPostal] = useState<boolean>(false);
  const [postalError, setPostalError] = useState<string>("");
  const [lookingUpBillingPostal, setLookingUpBillingPostal] = useState<boolean>(false);
  const [billingPostalError, setBillingPostalError] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<string>("");
  const [hasMounted, setHasMounted] = useState(false);
  const [postalCoords, setPostalCoords] = useState<{
    latitude?: string;
    longitude?: string;
    address?: string;
  } | null>(null);
  

  // Step 4 Loyalty Award Feedback State
  const [loyaltyAward, setLoyaltyAward] = useState<{
    awarded: boolean;
    pointsEarned?: number;
    newBalance?: number;
    tier?: string;
  } | null>(null);

  const { isLoggedIn, member } = useAuth();

  useEffect(() => {
    if (!member) return;
    if (!contactName)
      setContactName(`${member.firstName} ${member.lastName}`.trim());
    if (!contactEmail) setContactEmail(member.email);
    if (!contactPhone) setContactPhone(member.phone);
    if (member.defaultAddress) {
      if (!postalCode) setPostalCode(member.defaultAddress.postalCode);
      if (!addressLine1) setAddressLine1(member.defaultAddress.addressLine1);
      if (!unitNumber) setUnitNumber(member.defaultAddress.unitNumber);
    }
  }, [member]);

  // Unified Mount Effect: Step 4 redirect handling & Step 3 OAuth return restore
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const stepParam = params.get("step");

    if (stepParam === "4") {
      setStep(4);
      setConfirmedCheckoutId(params.get("checkoutId"));
      return;
    }

    // Only restore draft when returning from OAuth login to Step 3
    if (stepParam === "3") {
      const savedDraft = sessionStorage.getItem(STORAGE_KEY);
      if (savedDraft) {
        try {
          const draft = JSON.parse(savedDraft);
          if (draft.selectedTierId) {
            const matchedTier = tiers.find((t) => t._id === draft.selectedTierId);
            if (matchedTier) setSelectedTier(matchedTier);
          }
          if (draft.pax) setPax(Number(draft.pax));
          if (draft.selectedBySection) {
            setSelectedBySection(draft.selectedBySection);
          }
          if (draft.selectedPresentationId) {
            setSelectedPresentationId(draft.selectedPresentationId);
          }
          if (draft.selectedAddOns) setSelectedAddOns(draft.selectedAddOns);
          if (draft.eventDate) setEventDate(draft.eventDate);
          if (draft.eventTime) setEventTime(draft.eventTime);
          if (draft.contactName) setContactName(draft.contactName);
          if (draft.contactEmail) setContactEmail(draft.contactEmail);
          if (draft.contactPhone) setContactPhone(draft.contactPhone);
          if (typeof draft.billingSameAsDelivery === "boolean") {
            setBillingSameAsDelivery(draft.billingSameAsDelivery);
          }
          if (draft.billingPostalCode) setBillingPostalCode(draft.billingPostalCode);
          if (draft.billingAddressLine1) setBillingAddressLine1(draft.billingAddressLine1);
          if (draft.billingBuildingName) setBillingBuildingName(draft.billingBuildingName);
          if (draft.billingUnitNumber) setBillingUnitNumber(draft.billingUnitNumber);
          if (draft.paymentMethod) setPaymentMethod(draft.paymentMethod);
          if (draft.deliveryNotes) setDeliveryNotes(draft.deliveryNotes);
        } catch {
          sessionStorage.removeItem(STORAGE_KEY);
        }
      }
      setStep(3);
    } else {
      // Fresh visit to Step 1: clear any leftover draft from an earlier test
      sessionStorage.removeItem(STORAGE_KEY);
    }
  }, [tiers]);

  // Auto-fill empty Step 3 contact & address fields once member loads after login
  useEffect(() => {
    if (!isLoggedIn || !member) return;

    const fullName = `${member.firstName || ""} ${member.lastName || ""}`.trim();
    if (!contactName && fullName) setContactName(fullName);
    if (!contactEmail && member.email) setContactEmail(member.email);
    if (!contactPhone && member.phone) setContactPhone(member.phone);

    if (member.defaultAddress) {
      if (!addressLine1 && member.defaultAddress.addressLine1) {
        setAddressLine1(member.defaultAddress.addressLine1);
      }
      if (!unitNumber && member.defaultAddress.unitNumber) {
        setUnitNumber(member.defaultAddress.unitNumber);
      }
      if (!postalCode && member.defaultAddress.postalCode) {
        setPostalCode(member.defaultAddress.postalCode);
      }
    }
  }, [isLoggedIn, member]);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const showLoggedInUI = hasMounted && isLoggedIn;

  const step4ProcessedRef = useRef<string | null>(null);

  // Record Order & Award Loyalty Points on Step 4 Return
  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const currentStep = params.get("step");
    const checkoutId = params.get("checkoutId");
    const urlTotal = Number(params.get("total") || 0);

    if (currentStep !== "4" || !checkoutId) {
      return;
    }

    let draft: any = {};
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        draft = JSON.parse(raw);
      }
    } catch {}

    const resolvedMemberId = String(member?._id || draft.memberId || "").trim();

    // Wait for member hydration if logged in and memberId is not yet in draft
    if (isLoggedIn && !resolvedMemberId) {
      return;
    }

    if (step4ProcessedRef.current === checkoutId) return;
    step4ProcessedRef.current = checkoutId;

    const finalName =
      draft.contactName ||
      contactName ||
      `${member?.firstName || ""} ${member?.lastName || ""}`.trim();
    const finalEmail = draft.contactEmail || contactEmail || member?.email || "";
    const finalTotal = Number(draft.grandTotal || urlTotal || 0);

    async function finalizeStep4Order() {
      let earnedPoints = 0;

      // 1. Award loyalty points if logged in or draft has a memberId
      if ((isLoggedIn || Boolean(resolvedMemberId)) && finalTotal > 0) {
        try {
          const loyaltyRes = await fetch("/api/loyalty/award", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              checkoutId,
              orderType: "Catering",
              memberId: resolvedMemberId,
              fallbackTotal: finalTotal,
              name: finalName,
              email: finalEmail,
            }),
          });
          const loyaltyData = await loyaltyRes.json();

          if (loyaltyRes.ok && loyaltyData) {
            earnedPoints = Number(
              loyaltyData.pointsEarned ??
                loyaltyData.points ??
                Math.floor(finalTotal)
            );
            setLoyaltyAward({
              ...loyaltyData,
              awarded: true,
              pointsEarned: earnedPoints,
            });
          } else {
            console.error("Loyalty award failed:", loyaltyData);
          }
        } catch (err) {
          console.error("Loyalty award error:", err);
        }
      }

      // 2. Save full catering order record to Wix CMS (deduped by checkoutId in /api/orders)
      if (finalEmail) {
        try {
          await fetch("/api/orders", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              checkoutId,
              memberId: resolvedMemberId,
              customerEmail: finalEmail,
              customerName: finalName,
              customerPhone: draft.contactPhone || contactPhone || "",
              packageTitle: draft.packageTitle || "",
              pax: Number(draft.pax || 0),
              eventDate: draft.eventDate || "",
              eventTime: draft.eventTime || "",
              deliveryAddress: draft.deliveryAddress || "",
              billingAddress: draft.billingAddress || draft.deliveryAddress || "",
              billingContactName: draft.billingContactName || "",
              billingContactEmail: draft.billingContactEmail || "",
              billingContactPhone: draft.billingContactPhone || "",
              menuSelections: Array.isArray(draft.menuSelections)
                ? draft.menuSelections
                : [],
              presentationTitle: draft.presentationTitle || "",
              addOnsSummary: Array.isArray(draft.addOnsSummary)
                ? draft.addOnsSummary
                : [],
              subtotal: Number(draft.subtotal || 0),
              deliveryFee: Number(draft.deliveryFee ?? DELIVERY_TEARDOWN_FEE),
              serviceCharge: Number(draft.serviceCharge || 0),
              gstAmount: Number(draft.gstAmount || 0),
              grandTotal: finalTotal,
              pointsEarned: earnedPoints,
              status: "Confirmed",
              paymentMethod:
                draft.paymentMethod === "paynow" || paymentMethod === "paynow"
                  ? "PayNow"
                  : "Credit Card",
              contact2Name: draft.contact2Name || "",
              contact2Phone: draft.contact2Phone || "",
              deliveryNotes: draft.deliveryNotes || "",
            }),
          });
        } catch (err) {
          console.error("Order recording error:", err);
        }
      }

      sessionStorage.removeItem(STORAGE_KEY);
    }

    finalizeStep4Order();
  }, [isLoggedIn, member]);

  // Singapore 6-Digit Postal Code Lookup
  useEffect(() => {
    const cleaned = postalCode.replace(/\D/g, "");
    if (cleaned.length !== 6) {
      setPostalError("");
      setPostalCoords(null);
      return;
    }

    const controller = new AbortController();

    async function lookupSingaporePostal() {
      setLookingUpPostal(true);
      setPostalError("");

      try {
        const res = await fetch(`/api/postcode?postal=${cleaned}`, {
          signal: controller.signal,
        });
        const data = await res.json();

        if (!res.ok) {
          setPostalError(data.error || "Postal code not found.");
          setPostalCoords(null);
          return;
        }

        if (data.streetAddress) {
          setAddressLine1(data.streetAddress);
        }
        if (data.building) {
          setBuildingName(data.building);
        }

        setPostalCoords({
          latitude: data.latitude ?? data.LATITUDE ?? null,
          longitude: data.longitude ?? data.LONGITUDE ?? null,
          address: data.streetAddress || data.ADDRESS || "",
        });
      } catch (err: any) {
        if (err.name !== "AbortError") {
          setPostalError("Could not auto-fill address. Please enter manually.");
          setPostalCoords(null);
        }
      } finally {
        setLookingUpPostal(false);
      }
    }

    lookupSingaporePostal();
    return () => controller.abort();
  }, [postalCode]);

  // Singapore 6-Digit Billing Postal Code Lookup (when billingSameAsDelivery is unchecked)
  useEffect(() => {
    if (billingSameAsDelivery) {
      setBillingPostalError("");
      setLookingUpBillingPostal(false);
      return;
    }

    const cleaned = billingPostalCode.replace(/\D/g, "");
    if (cleaned.length !== 6) {
      setBillingPostalError("");
      return;
    }

    const controller = new AbortController();

    async function lookupBillingSingaporePostal() {
      setLookingUpBillingPostal(true);
      setBillingPostalError("");

      try {
        const res = await fetch(`/api/postcode?postal=${cleaned}`, {
          signal: controller.signal,
        });
        const data = await res.json();

        if (!res.ok) {
          setBillingPostalError(data.error || "Postal code not found.");
          return;
        }

        if (data.streetAddress) {
          setBillingAddressLine1(data.streetAddress);
        }
        if (data.building) {
          setBillingBuildingName(data.building);
        }
      } catch (err: any) {
        if (err.name !== "AbortError") {
          setBillingPostalError(
            "Could not auto-fill billing address. Please enter manually."
          );
        }
      } finally {
        setLookingUpBillingPostal(false);
      }
    }

    lookupBillingSingaporePostal();
    return () => controller.abort();
  }, [billingPostalCode, billingSameAsDelivery]);

  // Resolve Detailed Selected Add-Ons (from CMS AddOnGroups / AddOnOptions)
  const resolvedSelectedAddOns = useMemo(() => {
    return selectedAddOns
      .map((sel) => {
        const group = addOnGroups.find((g) =>
          g.options.some((o) => o._id === sel.optionId)
        );
        const option = group?.options.find((o) => o._id === sel.optionId);
        if (!group || !option) return null;

        const isFreeFlowBar =
          group.selectionMode === "single" &&
          (group.title.toLowerCase().includes("free flow") ||
            Boolean(option.customPickers) ||
            option.inclusions.length > 0);

        const effectiveBarPax = Math.max(20, sel.barPax ?? pax);
        const effectiveBarHours = Math.max(2, sel.barHours ?? 2);
        const effectiveBarStart = sel.barStartTime || eventTime;

        const lineTotal = isFreeFlowBar
          ? option.price * effectiveBarPax * effectiveBarHours
          : option.pricingType === "per_pax"
          ? option.price * pax
          : option.price * sel.quantity;

        const barScheduleDetail = isFreeFlowBar
          ? `${effectiveBarPax} pax, ${effectiveBarHours} hrs, starts ${effectiveBarStart}`
          : "";

        const drinkDetails = Object.entries(sel.pickedItems || {})
          .filter(([, list]) => list.length > 0)
          .map(([key, list]) => `${key}: ${list.join(", ")}`)
          .join(" | ");

        const pickedDetails = [barScheduleDetail, drinkDetails]
          .filter(Boolean)
          .join(" • ");

        return {
          ...sel,
          groupTitle: group.title,
          optionTitle: option.title,
          pricingType: option.pricingType,
          unitPrice: option.price,
          lineTotal,
          pickedDetails,
          isFreeFlowBar,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [selectedAddOns, addOnGroups, pax, eventTime]);

  if (!tiers || tiers.length === 0) {
    return (
      <div className="mx-auto max-w-6xl p-6 text-center text-gray-500">
        No catering packages found. Check that your products are visible in Wix
        Stores.
      </div>
    );
  }

  const rules = getRuleForTier(selectedTier);
  const paxStep = Math.max(1, Number(rules?.paxInterval || 5));

  const normalizePax = (rawValue: number) => {
    const min = rules.minPax || 20;
    const max = rules.maxPax || 500;
    const clamped = Math.min(max, Math.max(min, rawValue));
    const offset = clamped - min;
    const snapped = min + Math.round(offset / paxStep) * paxStep;
    return Math.min(max, Math.max(min, snapped));
  };

    // Local YYYY-MM-DD (avoids UTC off-by-one shifts in Singapore UTC+8)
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
  

  const getBlackoutForDate = (date: string) => {
    const tierCats: string[] = selectedTier?.collectionIds || [];

    return (
      blackoutDates.find((rule) => {
        const start = rule.startDate;
        const end = rule.endDate || rule.startDate;
        if (!start || date < start || date > end) return false;
        if (!Array.isArray(rule.categoryIds)) return false;
        if (rule.categoryIds.length === 0) return true;

        return rule.categoryIds.some(
          (id) =>
            tierCats.includes(id) ||
            (categorySlug && id.toLowerCase() === categorySlug.toLowerCase())
        );
      }) || null
    );
  };

  // Check if eventDate falls inside any blackout window for the selected tier's category
  const activeBlackout = useMemo(() => {
    return eventDate ? getBlackoutForDate(eventDate) : null;
  }, [eventDate, selectedTier, blackoutDates, categorySlug]);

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

  useEffect(() => {
    if (!eventDate) return;
    const [year, month] = eventDate.split("-").map(Number);
    if (year && month) setCalendarMonth(new Date(year, month - 1, 1));
  }, [eventDate]);

  // Normalize flat vs nested Wix CMS dish items
  const normalizedDishes = dishes.map((d) => ({
    _id: d._id,
    title: d.data?.title || d.title || "",
    category: d.data?.category || d.category || "",
    description: d.data?.description || d.description || "",
  }));

  const canapeList = normalizedDishes.filter(
    (d) => d.category.toLowerCase() === "canape"
  );
  const beverageList = normalizedDishes.filter(
    (d) => d.category.toLowerCase() === "beverage"
  );

  // Strict Backward-Only Step Navigation
  const canNavigateToStep = (targetStep: 1 | 2 | 3 | 4): boolean => {
    if (step === 4) return false;
    return targetStep < step;
  };

  const handleTierChange = (tier: any) => {
    const nextRules = getRuleForTier(tier);
    const nextTierCats: string[] = tier?.collectionIds || [];

    setSelectedTier(tier);
    setSelectedBySection({});
    setPax(nextRules.minPax);

    // Strip any previously selected add-ons that aren't allowed for the new tier's categories
    setSelectedAddOns((prev) =>
      prev.filter((sel) => {
        const group = addOnGroups.find((g) =>
          g.options.some((o) => o._id === sel.optionId)
        );
        if (!group) return false;
        if (group.applicableCategoryIds.length === 0) return true;
        return group.applicableCategoryIds.some(
          (catId) =>
            nextTierCats.includes(catId) ||
            (categorySlug && catId.toLowerCase() === categorySlug.toLowerCase())
        );
      })
    );

    if (eventTime < nextRules.startTime || eventTime > nextRules.endTime) {
      setEventTime(nextRules.startTime);
    }
  };

  const toggleDish = (
    title: string,
    current: string[],
    setFn: (val: string[]) => void,
    max: number
  ) => {
    if (current.includes(title)) {
      setFn(current.filter((item) => item !== title));
    } else if (current.length < max) {
      setFn([...current, title]);
    }
  };

  const updateAddOnQty = (productId: string, delta: number) => {
    setAddOnQuantities((prev) => {
      const next = Math.max(0, (prev[productId] || 0) + delta);
      if (next === 0) {
        const { [productId]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [productId]: next };
    });
  };

  // Step 1 Validation
  const isPastDate = Boolean(eventDate && eventDate < minSelectableDate);
  const isDateAvailable =
    eventDate.trim().length > 0 && !isPastDate && !activeBlackout;
  const isValidPax =
    pax >= rules.minPax &&
    pax <= rules.maxPax &&
    (pax - rules.minPax) % paxStep === 0;
  const isValidTime = eventTime >= rules.startTime && eventTime <= rules.endTime;


  const activeSections: MenuSection[] = rules?.sections || [];
  const isFixedMenuTier = activeSections.length === 0;

  // 1. Sections with their own dedicated cap (e.g., Beverages = 1, Mains = 2)
  const dedicatedChoiceSections = activeSections.filter(
    (sec) => sec.selectionType === "choice" && sec.selectLimit > 0
  );

  // 2. Sections with selectLimit === 0 that share `rules.limitProduct` (e.g., 5 food tabs = 3 total)
  const pooledChoiceSections = activeSections.filter(
    (sec) => sec.selectionType === "choice" && sec.selectLimit === 0
  );
  const pooledLimit = rules?.limitProduct || 0;
  const totalPooledSelected = pooledChoiceSections.reduce(
    (sum, sec) => sum + (selectedBySection[sec._id]?.length || 0),
    0
  );

  const areDedicatedComplete = dedicatedChoiceSections.every(
    (sec) => (selectedBySection[sec._id]?.length || 0) === sec.selectLimit
  );

  const isPooledComplete =
    pooledChoiceSections.length === 0 ||
    pooledLimit === 0 ||
    totalPooledSelected === pooledLimit;

  const isStep1Complete =
    Boolean(selectedTier) &&
    areDedicatedComplete &&
    isPooledComplete &&
    isValidPax &&
    isValidTime &&
    isDateAvailable;

  // Step 2 Selection & Validation
  const activePresentation = presentations.find(
    (p) => p._id === selectedPresentationId
  );
  const isStep2Complete =
    presentations.length === 0 || Boolean(activePresentation);

  // Step 3 Validation
  const isBillingValid =
    billingSameAsDelivery ||
    (billingPostalCode.trim().length === 6 &&
      billingAddressLine1.trim().length > 0);

  const isStairsValid =
    hasLiftLanding || (Number.isFinite(stairFlights) && stairFlights >= 1);

  // Pricing Calculations
  const baseUnitPrice = Number(selectedTier?.priceData?.price || 0);
  const packageSubtotal = baseUnitPrice * pax;
  const presentationPrice = getPresentationPrice(activePresentation, pax);

  const legacyActiveAddOns = addOns
    .filter((item) => (addOnQuantities[item._id] || 0) > 0)
    .map((item) => ({
      ...item,
      quantity: addOnQuantities[item._id],
      lineTotal: item.price * addOnQuantities[item._id],
    }));

  const legacyAddOnsSubtotal = legacyActiveAddOns.reduce(
    (sum, item) => sum + item.lineTotal,
    0
  );
  const cmsAddOnsSubtotal = resolvedSelectedAddOns.reduce(
    (sum, item) => sum + item.lineTotal,
    0
  );

  const locationSurcharge = useMemo(
    () => getLocationSurcharge(postalCode, postalCoords || undefined),
    [postalCode, postalCoords]
  );

  const yachtSurcharge = isYachtEvent ? 120 : 0;
  const effectiveStairFlights = !hasLiftLanding
    ? Math.max(1, Number(stairFlights) || 1)
    : 0;
  const stairsSurcharge = effectiveStairFlights * 50;

  // Singapore F&B Standard: 10% Service Charge, then 9% GST on (Subtotal + Delivery + Service Charge)
  const baseDeliveryFee = DELIVERY_TEARDOWN_FEE;
  const deliveryFee =
    baseDeliveryFee +
    locationSurcharge.amount +
    yachtSurcharge +
    stairsSurcharge;

  const preTaxSubtotal =
    packageSubtotal +
    presentationPrice +
    legacyAddOnsSubtotal +
    cmsAddOnsSubtotal;

  const serviceCharge = Number(((preTaxSubtotal + deliveryFee) * 0.1).toFixed(2));
  const gstAmount = Number(
    ((preTaxSubtotal + serviceCharge + deliveryFee) * 0.09).toFixed(2)
  );
  const grandTotal = Number(
    (preTaxSubtotal + serviceCharge + deliveryFee + gstAmount).toFixed(2)
  );

  // Synced Billing Values (mirrors Delivery & Site Contact 1 live when checked)
  const displayedBillingContactTitle = billingSameAsDelivery
    ? contact1Title
    : billingContactTitle;
  const displayedBillingContactName = billingSameAsDelivery
    ? contactName
    : billingContactName;
  const displayedBillingContactEmail = billingSameAsDelivery
    ? contactEmail
    : billingContactEmail;
  const displayedBillingContactCode = billingSameAsDelivery
    ? contact1CountryCode
    : billingContactCountryCode;
  const displayedBillingContactPhone = billingSameAsDelivery
    ? contactPhone
    : billingContactPhone;

  const displayedBillingPostal = billingSameAsDelivery
    ? postalCode
    : billingPostalCode;
  const displayedBillingStreet = billingSameAsDelivery
    ? addressLine1
    : billingAddressLine1;
  const displayedBillingBuilding = billingSameAsDelivery
    ? buildingName
    : billingBuildingName;
  const displayedBillingUnit = billingSameAsDelivery
    ? unitNumber
    : billingUnitNumber;

  // Step 3 Missing Fields Tracker (drives validation & disabled button label)
  const missingStep3Fields = useMemo(() => {
    const missing: string[] = [];

    if (postalCode.trim().length !== 6) missing.push("Delivery Postal Code");
    if (!addressLine1.trim()) missing.push("Street Address");
    if (!hasLiftLanding && (!Number.isFinite(stairFlights) || stairFlights < 1)) {
      missing.push("Flights of Stairs");
    }
    if (!contactName.trim()) missing.push("Contact 1 Name");
    if (contactPhone.trim().length < 8) missing.push("Contact 1 Mobile");
    if (!contactEmail.includes("@")) missing.push("Email Address");

    if (!billingSameAsDelivery) {
      if (!billingContactName.trim()) {
        missing.push("Billing Contact Name");
      }
      if (!billingContactEmail.includes("@")) {
        missing.push("Billing Email");
      }
      if (billingContactPhone.trim().length < 8) {
        missing.push("Billing Mobile");
      }
      if (billingPostalCode.trim().length !== 6) {
        missing.push("Billing Postal Code");
      }
      if (!billingAddressLine1.trim()) {
        missing.push("Billing Street Address");
      }
    }

    return missing;
  }, [
    postalCode,
    addressLine1,
    hasLiftLanding,
    stairFlights,
    contactName,
    contactPhone,
    contactEmail,
    billingSameAsDelivery,
    billingPostalCode,
    billingAddressLine1,
  ]);

  const isStep3AddressValid = missingStep3Fields.length === 0;

  const step3BlockedLabel =
    missingStep3Fields.length > 0
      ? `Complete ${missingStep3Fields.slice(0, 2).join(", ")}${
          missingStep3Fields.length > 2
            ? ` (+${missingStep3Fields.length - 2} more)`
            : ""
        }`
      : "";

  // Step 3 Login: Save full Step 1–3 draft & redirect to Wix OAuth
  const handleLoginAtStep3 = async () => {
    if (!isStep1Complete || !selectedTier) return;
    setLoading(true);
    setCheckoutError("");

    try {
      const returnToStep3Url = new URL(window.location.href);
      returnToStep3Url.searchParams.set("step", "3");
      const relativeReturnPath = `${returnToStep3Url.pathname}${returnToStep3Url.search}`;

      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          selectedTierId: selectedTier._id,
          packageTitle:
            rules?.title?.trim() || selectedTier.name.split("–")[0].trim(),
          pax,
          selectedBySection,
          selectedPresentationId,
          presentationTitle: activePresentation?.title || "",
          selectedAddOns,
          menuSelections: resolvedMenuSelections,
          eventDate,
          eventTime,
          postalCode,
          addressLine1,
          buildingName,
          unitNumber,
          isYachtEvent,
          hasLiftLanding,
          stairFlights,
          contact1Title,
          contactName,
          contactEmail,
          contact1CountryCode,
          contactPhone,
          contact2Title,
          contact2Name,
          contact2CountryCode,
          contact2Phone,
          deliveryNotes,
          billingSameAsDelivery,
          billingPostalCode,
          billingAddressLine1,
          billingBuildingName,
          billingUnitNumber,
          paymentMethod,
          subtotal: preTaxSubtotal,
          serviceCharge,
          deliveryFee,
          gstAmount,
          grandTotal,
        })
      );

      sessionStorage.setItem("oauth_return_to", relativeReturnPath);
      await loginWithWixHostedAuth(relativeReturnPath);
    } catch (err: any) {
      console.error("Login redirect error:", err);
      setCheckoutError(
        err?.message || "Unable to start sign-in. Please try again."
      );
      setLoading(false);
    }
  };

  // Step 3 -> Step 4: Create Direct Checkout & Redirect to Wix Payment
  const handleProceedToPayment = async (asGuest: boolean) => {
    const formattedContact1Name = `${contact1Title} ${contactName.trim()}`.trim();
      const [firstName, ...restName] = formattedContact1Name.split(" ");
      const lastName = restName.join(" ") || "-";

      const formattedContact1Phone = `${contact1CountryCode}${contactPhone
        .trim()
        .replace(/^0+/, "")}`;

      const fullStreetAddress = [
        addressLine1.trim(),
        buildingName.trim(),
        unitNumber.trim(),
      ]
        .filter(Boolean)
        .join(", ");

      const billingStreetAddress = billingSameAsDelivery
        ? fullStreetAddress
        : [
            billingAddressLine1.trim(),
            billingBuildingName.trim(),
            billingUnitNumber.trim(),
          ]
            .filter(Boolean)
            .join(", ");

      const effectiveBillingPostal = billingSameAsDelivery
        ? postalCode.trim()
        : billingPostalCode.trim();

      const resolvedBillingContactName = billingSameAsDelivery
        ? formattedContact1Name
        : `${billingContactTitle} ${billingContactName.trim()}`.trim();

      const resolvedBillingContactEmail = billingSameAsDelivery
        ? contactEmail.trim()
        : billingContactEmail.trim();

      const resolvedBillingContactPhone = billingSameAsDelivery
        ? formattedContact1Phone
        : `${billingContactCountryCode}${billingContactPhone
            .trim()
            .replace(/^0+/, "")}`;

      const formattedContact2Name = contact2Name.trim()
        ? `${contact2Title} ${contact2Name.trim()}`.trim()
        : "";

      const formattedContact2Phone = contact2Phone.trim()
        ? `${contact2CountryCode}${contact2Phone.trim().replace(/^0+/, "")}`
        : "";

    if (!isStep1Complete || !isStep3AddressValid || !selectedTier) return;
    setLoading(true);
    setCheckoutError("");

    try {
      // 1. Trigger Wix Member OAuth Login if user selected "Log In & Pay"
      if (!asGuest && !isLoggedIn && !wixClient.auth.loggedIn()) {
        const returnToStep3Url = new URL(window.location.href);
        returnToStep3Url.searchParams.set("step", "3");
        const relativeReturnPath = `${returnToStep3Url.pathname}${returnToStep3Url.search}`;

        // Save Step 1–3 selections before leaving Next.js
        sessionStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            selectedTierId: selectedTier._id,
            packageTitle:
              rules?.title?.trim() || selectedTier.name.split("–")[0].trim(),
            pax,
            selectedBySection,
            selectedPresentationId,
            presentationTitle: activePresentation?.title || "",
            selectedAddOns,
            menuSelections: resolvedMenuSelections,
            eventDate,
            eventTime,
            contactName,
            contactEmail,
            contactPhone,
            postalCode,
            addressLine1,
            unitNumber,
            contact2Name: formattedContact2Name,
            contact2Phone: formattedContact2Phone,
            deliveryNotes: deliveryNotes.trim(),
            subtotal: preTaxSubtotal,
            serviceCharge,
            deliveryFee,
            gstAmount,
            grandTotal,
            billingContactName: resolvedBillingContactName,
            billingContactEmail: resolvedBillingContactEmail,
            billingContactPhone: resolvedBillingContactPhone,
          })
        );

        sessionStorage.setItem("oauth_return_to", relativeReturnPath);
        await loginWithWixHostedAuth(relativeReturnPath);
        return;
      }

      // 2. Build browser-safe catalogItems array for Wix Cart V2
      const lineItems: any[] = [
        {
          catalogReference: {
            appId: WIX_STORES_APP_ID,
            catalogItemId: selectedTier._id,
          },
          quantity: pax,
        },
      ];

      // 3. Add Table Presentation Styling as its own separate line item
      const presentationProductId =
        activePresentation?.productId ||
        presentations.find((p) => p.productId)?.productId ||
        process.env.NEXT_PUBLIC_WIX_TABLE_STYLING_PRODUCT_ID;

      if (presentationPrice > 0) {
        if (!presentationProductId) {
          throw new Error(
            "Missing Store productId for Table Presentation in CateringPresentations CMS."
          );
        }

        lineItems.push({
          catalogReference: {
            appId: WIX_STORES_APP_ID,
            catalogItemId: presentationProductId,
          },
          quantity: Math.round(presentationPrice),
        });
      }

      // 4. Add CMS Add-Ons + Delivery & Teardown Fee + Service Charge (10%) + GST (9%) as whole dollars ($1) + cents ($0.01)
      const customDollarProductId =
        process.env.NEXT_PUBLIC_WIX_CUSTOM_DOLLAR_PRODUCT_ID;
      const customCentProductId =
        process.env.NEXT_PUBLIC_WIX_CUSTOM_ADDON_PRODUCT_ID;

      const totalCents = Math.round(
        (cmsAddOnsSubtotal + serviceCharge + gstAmount + deliveryFee) * 100
      );
      const wholeDollars = Math.floor(totalCents / 100);
      const remainingCents = totalCents % 100;

      if (wholeDollars > 0) {
        if (!customDollarProductId) {
          throw new Error(
            "Missing NEXT_PUBLIC_WIX_CUSTOM_DOLLAR_PRODUCT_ID for checkout."
          );
        }

        lineItems.push({
          catalogReference: {
            appId: WIX_STORES_APP_ID,
            catalogItemId: customDollarProductId,
          },
          quantity: wholeDollars,
        });
      }

      if (remainingCents > 0) {
        if (!customCentProductId) {
          throw new Error(
            "Missing NEXT_PUBLIC_WIX_CUSTOM_ADDON_PRODUCT_ID for checkout."
          );
        }

        lineItems.push({
          catalogReference: {
            appId: WIX_STORES_APP_ID,
            catalogItemId: customCentProductId,
          },
          quantity: remainingCents,
        });
      }

      // 5. Add legacy Store Product Add-Ons if any
      legacyActiveAddOns.forEach((addOn) => {
        lineItems.push({
          catalogReference: {
            appId: WIX_STORES_APP_ID,
            catalogItemId: addOn._id,
          },
          quantity: addOn.quantity,
        });
      });

      // 6. Create isolated checkout directly (uses formattedContact1Name, billingStreetAddress, effectiveBillingPostal from top of handler)
      const createdCart = await wixClient.cartV2.createCart({
        catalogItems: lineItems,
        cart: {
          customerInfo: {
            email: contactEmail.trim(),
            firstName,
            lastName,
            phone: formattedContact1Phone,
          },
          deliveryInfo: {
            address: {
              addressLine1: fullStreetAddress,
              postalCode: postalCode.trim(),
              country: "SG",
            },
          },
          paymentInfo: {
            billingAddress: {
              addressLine1: billingStreetAddress,
              postalCode: effectiveBillingPostal,
              country: "SG",
            },
          },
        },
      });

      if (!createdCart?._id) {
        throw new Error("Failed to create Cart V2.");
      }

      const exactCheckoutTotal = grandTotal.toFixed(2);

      const returnUrl = new URL(window.location.href);
      returnUrl.searchParams.set("step", "4");
      returnUrl.searchParams.set("checkoutId", createdCart._id);
      returnUrl.searchParams.set("total", exactCheckoutTotal);

      const structuredAddOns = [
        ...resolvedSelectedAddOns.map((item) => ({
          groupTitle: item.groupTitle,
          optionTitle: item.optionTitle,
          quantity: item.quantity,
          pricingType: item.pricingType,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
          pickedDetails: item.pickedDetails || undefined,
          isFreeFlowBar: item.isFreeFlowBar,
          barPax: item.barPax,
          barHours: item.barHours,
          barStartTime: item.barStartTime,
        })),
        ...legacyActiveAddOns.map((item) => ({
          groupTitle: "Add-On",
          optionTitle: item.name,
          quantity: item.quantity,
          pricingType: "fixed",
          unitPrice: item.price,
          lineTotal: item.lineTotal,
        })),
      ];

      const packageTitle =
        rules?.title?.trim() || selectedTier.name.split("–")[0].trim();

      const deliveryAddress = [
        addressLine1.trim(),
        buildingName.trim(),
        unitNumber.trim(),
        postalCode.trim() ? `Singapore ${postalCode.trim()}` : "",
      ]
        .filter(Boolean)
        .join(", ");

      const billingAddress = billingSameAsDelivery
        ? deliveryAddress
        : [
            billingAddressLine1.trim(),
            billingBuildingName.trim(),
            billingUnitNumber.trim(),
            billingPostalCode.trim()
              ? `Singapore ${billingPostalCode.trim()}`
              : "",
          ]
            .filter(Boolean)
            .join(", ");

      // Save ALL Step 1–3 selections (including billingAddress & paymentMethod) before leaving Next.js
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          selectedTierId: selectedTier._id,
          memberId: member?._id || "",
          packageTitle,
          pax,
          selectedPresentationId,
          presentationTitle: activePresentation?.title || "",
          selectedAddOns,
          addOnsSummary: structuredAddOns,
          menuSelections: resolvedMenuSelections,
          eventDate,
          eventTime,
          contactName: formattedContact1Name,
          contactEmail,
          contactPhone: formattedContact1Phone,
          postalCode,
          addressLine1,
          buildingName,
          unitNumber,
          deliveryAddress,
          billingSameAsDelivery,
          billingPostalCode,
          billingAddressLine1,
          billingBuildingName,
          billingUnitNumber,
          billingAddress,
          contact2Name: formattedContact2Name,
          contact2Phone: formattedContact2Phone,
          deliveryNotes,
          paymentMethod, // "card" | "paynow"
          subtotal: preTaxSubtotal,
          serviceCharge,
          deliveryFee,
          gstAmount,
          grandTotal,
          billingContactName: resolvedBillingContactName,
          billingContactEmail: resolvedBillingContactEmail,
          billingContactPhone: resolvedBillingContactPhone,
        })
      );

      // Success URL -> Step 4
      const successUrl = new URL(
        window.location.origin + window.location.pathname
      );
      successUrl.searchParams.set("step", "4");
      successUrl.searchParams.set("checkoutId", createdCart._id);
      successUrl.searchParams.set("total", String(exactCheckoutTotal));

      const { redirectSession } =
        await wixClient.redirects.createRedirectSession({
          ecomCheckout: { checkoutId: createdCart._id },
          callbacks: {
            thankYouPageUrl: successUrl.toString(),
            postFlowUrl: returnUrl.toString(),
          },
        });

      if (redirectSession?.fullUrl) {
        window.location.href = redirectSession.fullUrl;
      }
    } catch (err: any) {
      console.error("Checkout error:", err);
      setCheckoutError(
        err?.message || "Unable to proceed to checkout. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const resolvedMenuSelections = activeSections
    .map((section) => {
      const pickedTitles =
        section.selectionType === "fixed"
          ? section.items.map((item) => item.title)
          : selectedBySection[section._id] || [];

      const richItems = pickedTitles.map((title) => {
        const matchedDish = section.items.find((d) => d.title === title);
        const imageUrl = matchedDish
          ? resolveWixImageUrl(
              (matchedDish as any).image ?? (matchedDish as any).data?.image
            )
          : "";
        return { title, imageUrl };
      });

      return {
        sectionId: section._id,
        title: section.title,
        selectionType: section.selectionType,
        selectLimit: section.selectLimit,
        items: pickedTitles, // Keeps string[] format for /api/orders & sessionStorage
        richItems,           // Includes { title, imageUrl } for UI display
      };
    })
    .filter((group) => group.items.length > 0);

  const STEPS = [
    { num: 1 as const, label: "1. Menu & Event" },
    { num: 2 as const, label: "2. Presentation & Add-Ons" },
    { num: 3 as const, label: "3. Address & Payment" },
    { num: 4 as const, label: "4. Confirmation" },
  ];

  return (
    <div className="mx-auto max-w-site space-y-8 p-6">
      {/* 4-Step Progress Bar (Backward-Only Clickable) */}
      <nav aria-label="Progress" className="border-b border-gray-200 pb-4">
        <ol className="grid grid-cols-2 gap-2 text-sm font-medium sm:grid-cols-4">
          {STEPS.map((item) => {
            const isCurrent = step === item.num;
            const isPast = step > item.num;
            const clickable = canNavigateToStep(item.num);

            return (
              <li key={item.num}>
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && setStep(item.num)}
                  className={`w-full rounded-lg px-3 py-2.5 text-center transition ${
                    isCurrent
                      ? "bg-black font-semibold text-white"
                      : clickable
                      ? "cursor-pointer bg-gray-100 text-black hover:bg-gray-200"
                      : isPast
                      ? "bg-gray-100 text-gray-500"
                      : "cursor-not-allowed text-gray-400"
                  }`}
                >
                  {item.label}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* =========================================================
          STEPS 1–3: BUILDER + STICKY SUMMARY SIDEBAR
      ========================================================= */}
      {step !== 4 ? (
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* LEFT COLUMN: Active Step Form (8 of 12 cols on desktop) */}
          <div className="space-y-8 lg:col-span-8">
            {step === 1 && (
              <div className="space-y-8">
                {console.log("categoryImageURL ",categoryImageUrl)}
                {categoryImageUrl && (
                  <div className="h-52 w-full overflow-hidden rounded-2xl border border-gray-200 bg-gray-100 sm:h-64">
                    <img
                      src={categoryImageUrl}
                      alt={categorySlug || "Catering Category"}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                {/* 2. Curated Spread Notice (e.g., Grazing Table where activeSections is empty) */}
                {isFixedMenuTier && selectedTier && (
                  <section className="rounded-xl border border-gray-200 bg-gray-50 p-5">
                    <h3 className="text-base font-semibold text-gray-900">
                      Curated Spread Included
                    </h3>
                    <p className="mt-1 text-sm text-gray-600">
                      {rules?.description ||
                        "This package comes as a complete, chef-curated spread sized to your guest count. No individual item selection is required."}
                    </p>
                  </section>
                )}

                {/* 3. Dynamic Menu Sections (Fixed & Choice Courses) */}
                {activeSections.map((section) => {
                  const isFixed = section.selectionType === "fixed";
                  const isPooled = !isFixed && section.selectLimit === 0;
                  const selectedItems = selectedBySection[section._id] || [];

                  return (
                    <section key={section._id}>
                      <div className="mb-3 flex items-center justify-between gap-4">
                        <div>
                          <h2 className="text-xl font-bold">{stripCmsTag(section.title)}</h2>
                          {section.description && (
                            <p className="mt-0.5 text-sm text-gray-500">
                              {section.description}
                            </p>
                          )}
                        </div>

                        {isFixed ? (
                          <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                            Included in Package
                          </span>
                        ) : isPooled ? (
                          <span className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-sm font-medium">
                            {selectedItems.length} picked ({totalPooledSelected} / {pooledLimit} total)
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-sm font-medium">
                            {selectedItems.length} / {section.selectLimit} selected
                          </span>
                        )}
                      </div>

                      {section.items.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-gray-200 p-4 text-sm text-gray-500">
                          No dishes assigned to this section yet.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {section.items.map((dish) => {
                            const dishImageUrl = resolveWixImageUrl(
                              (dish as any).image ?? (dish as any).data?.image
                            );

                            if (isFixed) {
                              return (
                                <div
                                  key={dish._id}
                                  className="flex items-start justify-between rounded-lg border border-gray-200 bg-gray-50/70 p-4"
                                >
                                  <div className="w-full">
                                    {dishImageUrl && (
                                      <div className="mb-2.5 h-32 w-full overflow-hidden rounded-lg bg-gray-100">
                                        <img
                                          src={dishImageUrl}
                                          alt={dish.title}
                                          loading="lazy"
                                          className="h-full w-full object-cover"
                                        />
                                      </div>
                                    )}
                                    <div className="font-medium text-gray-900">{dish.title}</div>
                                    {dish.description && (
                                      <div className="mt-0.5 text-xs text-gray-500">
                                        {dish.description}
                                      </div>
                                    )}
                                    {dish.dietaryTags && dish.dietaryTags.length > 0 && (
                                      <div className="mt-2 flex flex-wrap gap-1">
                                        {dish.dietaryTags.map((tag) => (
                                          <span
                                            key={tag}
                                            className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-gray-600 ring-1 ring-gray-200"
                                          >
                                            {tag}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  <span className="ml-2 text-sm font-semibold text-emerald-600">
                                    ✓
                                  </span>
                                </div>
                              );
                            }

                            const checked = selectedItems.includes(dish.title);
                            const disabled =
                              !checked &&
                              (isPooled
                                ? totalPooledSelected >= pooledLimit
                                : selectedItems.length >= section.selectLimit);

                            return (
                              <button
                                key={dish._id}
                                type="button"
                                disabled={disabled}
                                onClick={() =>
                                  toggleSectionItem(section._id, dish.title, section.selectLimit)
                                }
                                className={`group flex cursor-pointer items-start justify-between rounded-lg border p-4 text-left transition ${
                                  checked
                                    ? "border-black bg-gray-50 ring-1 ring-black"
                                    : disabled
                                    ? "cursor-not-allowed border-gray-100 opacity-40"
                                    : "border-gray-200 hover:border-gray-400"
                                }`}
                              >
                                <div className="w-full">
                                  {dishImageUrl && (
                                    <div className="mb-2.5 h-32 w-full overflow-hidden rounded-lg bg-gray-100">
                                      <img
                                        src={dishImageUrl}
                                        alt={dish.title}
                                        loading="lazy"
                                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                      />
                                    </div>
                                  )}
                                  <div className="font-medium">{dish.title}</div>
                                  {dish.description && (
                                    <div className="mt-0.5 text-xs text-gray-500">
                                      {dish.description}
                                    </div>
                                  )}
                                  {dish.dietaryTags && dish.dietaryTags.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-1">
                                      {dish.dietaryTags.map((tag) => (
                                        <span
                                          key={tag}
                                          className="rounded bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600"
                                        >
                                          {tag}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <span className="ml-2 text-lg font-bold">{checked ? "✓" : "+"}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}

            {/* =========================================================
                STEP 2: TABLE PRESENTATION (PAX-SCALED) & OPTIONAL ADD-ONS
            ========================================================= */}
            {step === 2 && (
              <div className="space-y-8">
                {/* Step 1 Selections Summary with Images (Above Presentation Section) */}
                <section className="rounded-2xl border border-gray-200 bg-gray-50 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
                    <div>
                      <h2 className="text-lg font-bold text-gray-900">
                        Your Menu & Event Selections
                      </h2>
                      <p className="mt-0.5 text-xs text-gray-600">
                        {rules?.title?.trim() || selectedTier.name.split("–")[0].trim()} •{" "}
                        <span className="font-semibold text-gray-900">{pax} pax</span> •{" "}
                        <span className="font-semibold text-gray-900">{eventDate}</span> at{" "}
                        <span className="font-semibold text-gray-900">{eventTime}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="cursor-pointer rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 transition hover:border-black"
                    >
                      Edit Step 1
                    </button>
                  </div>

                  {resolvedMenuSelections.length > 0 ? (
                    <div className="mt-4 space-y-5">
                      {resolvedMenuSelections.map((group) => (
                        <div key={group.sectionId}>
                          <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-gray-500">
                            {group.title}
                          </p>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                            {group.richItems.map((item) => (
                              <div
                                key={item.title}
                                className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-2.5 shadow-2xs"
                              >
                                {item.imageUrl ? (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.title}
                                    loading="lazy"
                                    className="h-14 w-14 shrink-0 rounded-lg object-cover bg-gray-100"
                                  />
                                ) : (
                                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-[10px] text-gray-400">
                                    No Image
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="line-clamp-2 text-sm font-medium text-gray-900">
                                    {item.title}
                                  </p>
                                  <span className="mt-0.5 inline-block text-[11px] font-semibold text-emerald-600">
                                    ✓ Selected
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-gray-600">
                      Chef-curated spread included for {pax} guests (no individual item selection required).
                    </p>
                  )}
                </section>
                <section>
                  <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h2 className="text-xl font-bold">
                        Select Table Presentation
                      </h2>
                      <p className="mt-1 text-sm text-gray-600">
                        Pricing scales automatically for your guest count (
                        {pax} pax).
                      </p>
                    </div>
                  </div>

                  {presentations.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">
                      No presentation options configured in Wix CMS yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      {presentations.map((pres) => {
                        const active = pres._id === activePresentation?._id;
                        const cardPrice = getPresentationPrice(pres, pax);

                        return (
                          <button
                            key={pres._id}
                            type="button"
                            onClick={() => setSelectedPresentationId(pres._id)}
                            className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition ${
                              active
                                ? "border-black bg-gray-50 ring-1 ring-black"
                                : "border-gray-200 hover:border-gray-400"
                            }`}
                          >
                            <div>
                              {pres.imageUrl && (
                                <img
                                  src={pres.imageUrl}
                                  alt={pres.title}
                                  className="mb-3 h-32 w-full rounded-lg object-cover"
                                />
                              )}
                              <div className="flex items-center justify-between font-semibold">
                                <span>{pres.title}</span>
                                {active && <span>✓</span>}
                              </div>
                              {pres.description && (
                                <p className="mt-1 text-xs text-gray-500">
                                  {pres.description}
                                </p>
                              )}
                            </div>

                            <div className="mt-3 border-t border-gray-100 pt-2 text-sm font-bold text-black">
                              {cardPrice === 0
                                ? "Complimentary"
                                : `+$${cardPrice.toFixed(2)} (${pax} pax)`}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section>
                  <h2 className="mb-1 text-xl font-bold">Optional Add-Ons</h2>
                  <p className="mb-4 text-sm text-gray-600">
                    Enhance your event with extra service staff, equipment, or
                    beverage upgrades.
                  </p>

                  {addOnGroups.length > 0 ? (
                    <Step2AddOns
                      addOnGroups={addOnGroups}
                      selectedTierCollectionIds={
                        selectedTier?.collectionIds || []
                      }
                      currentCategorySlug={categorySlug}
                      pax={pax}
                      paxInterval={paxStep}
                      eventTime={eventTime}
                      selectedAddOns={selectedAddOns}
                      onChangeSelectedAddOns={setSelectedAddOns}
                      drinkMenus={drinkMenus}
                    />
                  ) : addOns.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">
                      No optional add-ons available for this menu.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {addOns.map((item) => {
                        const qty = addOnQuantities[item._id] || 0;
                        return (
                          <div
                            key={item._id}
                            className="flex items-center justify-between rounded-xl border border-gray-200 p-4"
                          >
                            <div>
                              <div className="font-semibold">{item.name}</div>
                              {item.description && (
                                <div className="text-xs text-gray-500">
                                  {item.description}
                                </div>
                              )}
                              <div className="mt-1 text-sm font-medium text-gray-800">
                                {item.formattedPrice}
                              </div>
                            </div>

                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => updateAddOnQty(item._id, -1)}
                                disabled={qty === 0}
                                className="h-8 w-8 cursor-pointer rounded-lg border border-gray-300 font-bold disabled:opacity-30"
                              >
                                −
                              </button>
                              <span className="w-6 text-center font-semibold">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateAddOnQty(item._id, 1)}
                                className="h-8 w-8 cursor-pointer rounded-lg border border-gray-300 font-bold hover:border-black"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Step 2 Footer */}
                <div className="flex items-center justify-between rounded-xl bg-gray-50 p-6">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="cursor-pointer rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold hover:border-black"
                  >
                    ← Back to Step 1
                  </button>

                  <div className="text-right">
                    <div className="text-sm text-gray-500">
                      Estimated Total:{" "}
                      <span className="text-lg font-bold text-black">
                        ${grandTotal.toFixed(2)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!isStep2Complete}
                      onClick={() => setStep(3)}
                      className="mt-2 cursor-pointer rounded-lg bg-black px-6 py-3 font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300"
                    >
                      Next: Address & Payment →
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* =========================================================
                STEP 3: DELIVERY, SITE CONTACTS, BILLING & PAYMENT METHOD
            ========================================================= */}
            {step === 3 && (
              <div className="space-y-6">
                {/* GROUP 1 - DELIVERY */}
                <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <div className="border-b border-gray-100 pb-3">
                    <h2 className="text-xl font-bold text-gray-900">
                      1. Delivery
                    </h2>
                    <p className="mt-1 text-sm text-gray-600">
                      Where should our team deliver and set up your catering?
                    </p>
                  </div>

                  {/* First Row: Postal Code* */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Postal code *{" "}
                      {lookingUpPostal && (
                        <span className="ml-1 text-xs font-normal text-gray-500">
                          Looking up...
                        </span>
                      )}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      placeholder="e.g. 098269"
                      value={postalCode}
                      onChange={(e) =>
                        setPostalCode(
                          e.target.value.replace(/\D/g, "").slice(0, 6)
                        )
                      }
                      className="mt-1 w-full max-w-xs rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                    />
                    {postalError && (
                      <p className="mt-1 text-xs text-red-600">{postalError}</p>
                    )}
                    {locationSurcharge.amount > 0 && (
                      <p className="mt-1 text-xs font-medium text-amber-700">
                        +${locationSurcharge.amount.toFixed(2)}{" "}
                        {locationSurcharge.label} applies
                      </p>
                    )}
                  </div>

                  {/* Second Row: Street Address* */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Street Address *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Auto-fills from postal code (or enter street address)"
                      value={addressLine1}
                      onChange={(e) => setAddressLine1(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                    />
                  </div>

                  {/* Third Row: Building & Unit or Room */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Building
                      </label>
                      <input
                        type="text"
                        placeholder="Building / Condo / Venue name"
                        value={buildingName}
                        onChange={(e) => setBuildingName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Unit or room
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. #12-01 or Ballroom A"
                        value={unitNumber}
                        onChange={(e) => setUnitNumber(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Fourth Row: Is the event on a yacht?* */}
                  <div className="space-y-2 pt-1">
                    <label className="block text-sm font-medium text-gray-700">
                      Is the event on a yacht? *
                    </label>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => setIsYachtEvent(true)}
                        className={`cursor-pointer rounded-lg border px-5 py-2 text-sm font-semibold transition ${
                          isYachtEvent
                            ? "border-black bg-black text-white"
                            : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
                        }`}
                      >
                        Yes (+$120)
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsYachtEvent(false)}
                        className={`cursor-pointer rounded-lg border px-5 py-2 text-sm font-semibold transition ${
                          !isYachtEvent
                            ? "border-black bg-black text-white"
                            : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
                        }`}
                      >
                        No
                      </button>
                    </div>
                  </div>

                  {/* Fifth Row: Does the venue have lift landing?* */}
                  <div className="space-y-3 pt-1">
                    <label className="block text-sm font-medium text-gray-700">
                      Does the venue have lift landing? *
                    </label>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => setHasLiftLanding(true)}
                        className={`cursor-pointer rounded-lg border px-5 py-2 text-sm font-semibold transition ${
                          hasLiftLanding
                            ? "border-black bg-black text-white"
                            : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
                        }`}
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setHasLiftLanding(false)}
                        className={`cursor-pointer rounded-lg border px-5 py-2 text-sm font-semibold transition ${
                          !hasLiftLanding
                            ? "border-black bg-black text-white"
                            : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
                        }`}
                      >
                        No, Stairs only
                      </button>
                    </div>

                    {/* Inside Group 1 - Fifth Row: Lift Landing / Stairs */}
                    {!hasLiftLanding && (
                      <div className="max-w-sm rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="block text-xs font-semibold text-gray-800">
                            Flights of stairs to the setup area *
                          </label>
                          <span className="text-xs font-bold text-amber-800">
                            +$50 / flight (+${stairsSurcharge.toFixed(2)})
                          </span>
                        </div>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={stairFlights}
                          onChange={(e) =>
                            setStairFlights(
                              Math.max(1, Number(e.target.value) || 1)
                            )
                          }
                          className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold focus:border-black focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                </section>

                {/* GROUP 2 - SITE CONTACTS */}
                <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <div className="border-b border-gray-100 pb-3">
                    <h2 className="text-xl font-bold text-gray-900">
                      2. Site Contacts
                    </h2>
                    <p className="mt-1 text-sm text-gray-600">
                      Primary and backup points of contact on the event day.
                    </p>
                  </div>

                  {/* Contact 1 */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Contact 1 Name *
                      </label>
                      <div className="mt-1 flex gap-2">
                        <select
                          value={contact1Title}
                          onChange={(e) => setContact1Title(e.target.value)}
                          className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm font-medium focus:border-black focus:outline-none"
                        >
                          {["Mr", "Ms", "Mrs", "Mdm", "Dr"].map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required
                          placeholder="Alex Tan"
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Contact 1 Mobile *
                      </label>
                      <div className="mt-1 flex gap-2">
                        <select
                          value={contact1CountryCode}
                          onChange={(e) =>
                            setContact1CountryCode(e.target.value)
                          }
                          className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm font-medium focus:border-black focus:outline-none"
                        >
                          <option value="+65">+65</option>
                          <option value="+60">+60</option>
                          <option value="+62">+62</option>
                          <option value="+1">+1</option>
                          <option value="+44">+44</option>
                        </select>
                        <input
                          type="tel"
                          required
                          placeholder="9123 4567"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Email Address* (Required for Order Confirmation & Wix Checkout) */}
                  <div className="max-w-md">
                    <label className="block text-sm font-medium text-gray-700">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="alex@company.com"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                    />
                  </div>

                  {/* Contact 2 */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Contact 2 Name
                      </label>
                      <div className="mt-1 flex gap-2">
                        <select
                          value={contact2Title}
                          onChange={(e) => setContact2Title(e.target.value)}
                          className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm font-medium focus:border-black focus:outline-none"
                        >
                          {["Mr", "Ms", "Mrs", "Mdm", "Dr"].map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder="Secondary contact (optional)"
                          value={contact2Name}
                          onChange={(e) => setContact2Name(e.target.value)}
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Contact 2 Mobile
                      </label>
                      <div className="mt-1 flex gap-2">
                        <select
                          value={contact2CountryCode}
                          onChange={(e) =>
                            setContact2CountryCode(e.target.value)
                          }
                          className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm font-medium focus:border-black focus:outline-none"
                        >
                          <option value="+65">+65</option>
                          <option value="+60">+60</option>
                          <option value="+62">+62</option>
                          <option value="+1">+1</option>
                          <option value="+44">+44</option>
                        </select>
                        <input
                          type="tel"
                          placeholder="Secondary mobile (optional)"
                          value={contact2Phone}
                          onChange={(e) => setContact2Phone(e.target.value)}
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Notes for our team */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Notes for our team
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Loading bay instructions, security registration, setup layout notes..."
                      value={deliveryNotes}
                      onChange={(e) => setDeliveryNotes(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
                    />
                  </div>
                </section>

                {/* GROUP 3 - BILLING (Always visible; disabled & synced when checked) */}
                <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <div className="border-b border-gray-100 pb-3">
                    <h2 className="text-xl font-bold text-gray-900">
                      3. Billing
                    </h2>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-gray-800">
                    <input
                      type="checkbox"
                      checked={billingSameAsDelivery}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setBillingSameAsDelivery(checked);
                        if (!checked) {
                          // Pre-populate editable billing contact & address when unchecked
                          setBillingContactTitle(contact1Title);
                          setBillingContactName(contactName);
                          setBillingContactEmail(contactEmail);
                          setBillingContactCountryCode(contact1CountryCode);
                          setBillingContactPhone(contactPhone);
                          setBillingPostalCode(postalCode);
                          setBillingAddressLine1(addressLine1);
                          setBillingBuildingName(buildingName);
                          setBillingUnitNumber(unitNumber);
                        }
                      }}
                      className="h-4 w-4 rounded border-gray-300 text-black focus:ring-black"
                    />
                    Billing details are the same as delivery
                  </label>

                  {/* Billing Contact Sub-Fields */}
                  <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Billing Contact Name *
                      </label>
                      <div className="mt-1 flex gap-2">
                        <select
                          disabled={billingSameAsDelivery}
                          value={displayedBillingContactTitle}
                          onChange={(e) =>
                            setBillingContactTitle(e.target.value)
                          }
                          className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm font-medium focus:border-black focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                        >
                          {["Mr", "Ms", "Mrs", "Mdm", "Dr"].map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          disabled={billingSameAsDelivery}
                          placeholder="Accounts / Finance Name"
                          value={displayedBillingContactName}
                          onChange={(e) =>
                            setBillingContactName(e.target.value)
                          }
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Billing Mobile *
                      </label>
                      <div className="mt-1 flex gap-2">
                        <select
                          disabled={billingSameAsDelivery}
                          value={displayedBillingContactCode}
                          onChange={(e) =>
                            setBillingContactCountryCode(e.target.value)
                          }
                          className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm font-medium focus:border-black focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                        >
                          <option value="+65">+65</option>
                          <option value="+60">+60</option>
                          <option value="+62">+62</option>
                          <option value="+1">+1</option>
                          <option value="+44">+44</option>
                        </select>
                        <input
                          type="tel"
                          disabled={billingSameAsDelivery}
                          placeholder="9123 4567"
                          value={displayedBillingContactPhone}
                          onChange={(e) =>
                            setBillingContactPhone(e.target.value)
                          }
                          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="max-w-md">
                    <label className="block text-sm font-medium text-gray-700">
                      Billing Email Address *
                    </label>
                    <input
                      type="email"
                      disabled={billingSameAsDelivery}
                      placeholder="accounts@company.com"
                      value={displayedBillingContactEmail}
                      onChange={(e) =>
                        setBillingContactEmail(e.target.value)
                      }
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                    />
                  </div>

                  {/* Billing Address Sub-Fields */}
                  <div className="space-y-4 pt-1">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Postal code *{" "}
                        {!billingSameAsDelivery && lookingUpBillingPostal && (
                          <span className="ml-1 text-xs font-normal text-gray-500">
                            Looking up...
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        disabled={billingSameAsDelivery}
                        placeholder="e.g. 048616"
                        value={displayedBillingPostal}
                        onChange={(e) =>
                          setBillingPostalCode(
                            e.target.value.replace(/\D/g, "").slice(0, 6)
                          )
                        }
                        className="mt-1 w-full max-w-xs rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                      />
                      {!billingSameAsDelivery && billingPostalError && (
                        <p className="mt-1 text-xs text-red-600">
                          {billingPostalError}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700">
                        Street Address *
                      </label>
                      <input
                        type="text"
                        disabled={billingSameAsDelivery}
                        placeholder="Billing street address"
                        value={displayedBillingStreet}
                        onChange={(e) =>
                          setBillingAddressLine1(e.target.value)
                        }
                        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-sm font-medium text-gray-700">
                          Building
                        </label>
                        <input
                          type="text"
                          disabled={billingSameAsDelivery}
                          placeholder="Building name"
                          value={displayedBillingBuilding}
                          onChange={(e) =>
                            setBillingBuildingName(e.target.value)
                          }
                          className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700">
                          Unit or room
                        </label>
                        <input
                          type="text"
                          disabled={billingSameAsDelivery}
                          placeholder="e.g. #10-01"
                          value={displayedBillingUnit}
                          onChange={(e) =>
                            setBillingUnitNumber(e.target.value)
                          }
                          className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                        />
                      </div>
                    </div>
                  </div>
                </section>

                {/* GROUP 4 - PAYMENT METHOD */}
                <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                  <div className="border-b border-gray-100 pb-3">
                    <h2 className="text-xl font-bold text-gray-900">
                      4. Payment Method
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("card")}
                      className={`flex cursor-pointer flex-col rounded-xl border p-4 text-left transition ${
                        paymentMethod === "card"
                          ? "border-black bg-gray-50 ring-1 ring-black"
                          : "border-gray-200 hover:border-gray-400"
                      }`}
                    >
                      <span className="text-sm font-bold text-gray-900">
                        Card
                      </span>
                      <span className="mt-1 text-xs text-gray-500">
                        Pay by credit or debit card
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPaymentMethod("paynow")}
                      className={`flex cursor-pointer flex-col rounded-xl border p-4 text-left transition ${
                        paymentMethod === "paynow"
                          ? "border-black bg-gray-50 ring-1 ring-black"
                          : "border-gray-200 hover:border-gray-400"
                      }`}
                    >
                      <span className="text-sm font-bold text-gray-900">
                        PayNow
                      </span>
                      <span className="mt-1 text-xs text-gray-500">
                        Scan a QR code with your banking app
                      </span>
                    </button>
                  </div>
                </section>

                {/* Step 3 Footer Navigation & Checkout Actions */}
                <section className="rounded-2xl bg-gray-50 p-6">
                  {checkoutError && (
                    <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                      {checkoutError}
                    </div>
                  )}

                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => setStep(1)}
                        className="cursor-pointer rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-xs font-semibold hover:border-black disabled:opacity-50"
                      >
                        ← Step 1
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => setStep(2)}
                        className="cursor-pointer rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-xs font-semibold hover:border-black disabled:opacity-50"
                      >
                        ← Step 2
                      </button>
                    </div>

                    {/* Main Step 3 Footer Buttons */}
                    {showLoggedInUI ? (
                      <button
                        type="button"
                        disabled={!isStep3AddressValid || loading}
                        onClick={() => handleProceedToPayment(false)}
                        className="cursor-pointer rounded-lg bg-emerald-600 px-6 py-3 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
                      >
                        {loading
                          ? "Preparing Payment..."
                          : !isStep3AddressValid
                          ? step3BlockedLabel
                          : "Proceed to Payment →"}
                      </button>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={handleLoginAtStep3}
                          className="cursor-pointer rounded-lg border border-black bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400"
                        >
                          {loading ? "Redirecting..." : "Log In & Pay"}
                        </button>
                        <button
                          type="button"
                          disabled={!isStep3AddressValid || loading}
                          onClick={() => handleProceedToPayment(true)}
                          className="cursor-pointer rounded-lg bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
                        >
                          {loading
                            ? "Creating Checkout..."
                            : !isStep3AddressValid
                            ? step3BlockedLabel
                            : "Pay as Guest →"}
                        </button>
                      </div>
                    )}
                  </div>
                  {!isStep3AddressValid && (
                    <p className="mt-3 text-right text-xs text-gray-500">
                      Fill in all required (*) contact and delivery fields above
                      to enable payment.
                    </p>
                  )}
                </section>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Sticky Cart / Order Summary (4 of 12 cols on desktop) */}
          <aside className="lg:sticky lg:top-6 lg:col-span-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h2 className="text-lg font-bold text-gray-900">
                  Your Catering Summary
                </h2>
                <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700">
                  {pax} pax
                </span>
              </div>

              {step === 1 && (
                <div className="mt-4 flex flex-col gap-4">
                  <div className="w-full">
                    <label className="block text-sm font-medium text-gray-700">
                      Guests ({rules.minPax}–{rules.maxPax})
                    </label>

                    <input
                      type="number"
                      min={rules.minPax}
                      max={rules.maxPax}
                      step={paxStep}
                      value={pax}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPax(Number.isNaN(val) ? rules.minPax : val);
                      }}
                      onBlur={(e) =>
                        setPax(normalizePax(Number(e.target.value) || rules.minPax))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          setPax(normalizePax(pax));
                        }
                      }}
                      className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-semibold"
                    />
                    {!isValidPax && (
                      <p className="mt-1 text-xs text-red-600">
                        Minimum of {rules.minPax} pax required.
                      </p>
                    )}
                  </div>

                  <div className="flex gap-4">
                    <div className="w-1/2">
                      <label className="block text-sm font-medium text-gray-700">
                        Event Date *
                      </label>
                      <div className="relative mt-1">
                        <input
                          type="text"
                          readOnly
                          placeholder="Select date"
                          value={
                            eventDate
                              ? new Date(`${eventDate}T00:00:00`).toLocaleDateString()
                              : ""
                          }
                          onFocus={() => setIsDatePickerOpen(true)}
                          onClick={() => setIsDatePickerOpen(true)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setIsDatePickerOpen(false);
                          }}
                          aria-haspopup="dialog"
                          aria-expanded={isDatePickerOpen}
                          aria-controls="event-date-picker"
                          className={`w-full rounded-lg border bg-white px-3 py-2 font-semibold ${
                            isPastDate || activeBlackout
                              ? "border-red-500 text-red-700"
                              : "border-gray-300"
                          } pr-10`}
                        />
                        <button
                          type="button"
                          aria-label="Open calendar"
                          aria-haspopup="dialog"
                          aria-expanded={isDatePickerOpen}
                          aria-controls="event-date-picker"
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
                            <rect
                              x="3.5"
                              y="5"
                              width="17"
                              height="16"
                              rx="2"
                            />
                            <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17" />
                          </svg>
                        </button>
                        {isDatePickerOpen && (
                          <div
                            id="event-date-picker"
                            role="dialog"
                            aria-label="Choose event date"
                            className="absolute left-0 top-full z-20 mt-1 w-72 rounded-lg border border-gray-300 bg-white p-3 shadow-lg"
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
                                  <span
                                    key={weekday}
                                    className="py-1 font-medium"
                                  >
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
                                const blackout = getBlackoutForDate(date);
                                const disabled =
                                  date < minSelectableDate || Boolean(blackout);

                                return (
                                  <button
                                    key={date}
                                    type="button"
                                    disabled={disabled}
                                    aria-label={`${date}${blackout ? ", unavailable" : ""}`}
                                    aria-pressed={eventDate === date}
                                    title={
                                      blackout?.reason ||
                                      (date < minSelectableDate
                                        ? "Requires at least 3 days advance notice"
                                        : undefined)
                                    }
                                    onClick={() => {
                                      setEventDate(date);
                                      setIsDatePickerOpen(false);
                                    }}
                                    className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm ${
                                      eventDate === date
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
                      {isPastDate && (
                        <p className="mt-1 text-xs text-red-600">
                          Please select today or a future date.
                        </p>
                      )}
                      {!isPastDate && activeBlackout && (
                        <p className="mt-1 text-xs text-red-600">
                          {activeBlackout.reason || "Closed for this category on the selected date."}
                        </p>
                      )}
                    </div>

                    <div className="w-1/2">
                      <label className="block text-sm font-medium text-gray-700">
                        Start Time {/*<br />  ({rules.startTime}–{rules.endTime})*/}
                      </label>
                      <WheelTimePicker
                        value={eventTime}
                        onChange={setEventTime}
                        minTime={rules.startTime}
                        maxTime={rules.endTime}
                      />
                      {!isValidTime && (
                        <p className="mt-1 text-xs text-red-600">
                          {rules.startTime}–{rules.endTime} only.
                        </p>
                      )}
                    </div>
                  </div>
                  <section>
                    <h2 className="mb-3 text-xl font-bold">
                      Choose Your Package Tier
                    </h2>
                    <div className="grid grid-cols-1 gap-3">
                      {tiers.map((tier) => {
                        const active = tier._id === selectedTier?._id;
                        // Call your rule resolver for THIS specific `tier`, not `selectedTier`
                        const thisTierRule = getRuleForTier(tier);
                        const cardTitle =
                          thisTierRule?.title?.trim() || tier.name.split("–")[0].trim();

                        return (
                          <button
                            key={tier._id}
                            type="button"
                            onClick={() => handleTierChange(tier)}
                            className={`cursor-pointer flex justify-between rounded-xl border p-4 text-left transition ${
                              active
                                ? "border-black bg-black text-white"
                                : "border-gray-200 hover:border-gray-400"
                            }`}
                          >
                            <div className="font-semibold">
                              {cardTitle}
                            </div>
                            <div className="mt-1 text-sm opacity-80">
                              {tier.priceData?.formatted?.price} / pax
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </div>
              )}

              <div className="mt-4 space-y-4 text-sm">
                {/* 1. Selected Package Tier */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-gray-900">
                      {selectedTier?.name?.split("–")[0].trim()}
                    </p>
                    <p className="text-xs text-gray-500">
                      ${baseUnitPrice.toFixed(2)} × {pax} guests
                    </p>
                  </div>
                  <span className="font-semibold text-gray-900">
                    ${packageSubtotal.toFixed(2)}
                  </span>
                </div>

                {/* 2. Event Schedule */}
                <div className="space-y-1 rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Event Date:</span>
                    <span className="font-medium text-gray-900">
                      {eventDate || "Not selected yet"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Start Time:</span>
                    <span className="font-medium text-gray-900">
                      {eventTime}
                    </span>
                  </div>
                </div>

                {/* 3. Selected & Included Menu Dishes */}
                {resolvedMenuSelections.length > 0 && (
                  <div className="space-y-2 border-t border-gray-100 pt-3">
                    {resolvedMenuSelections.map((group) => (
                      console.log("Rendering group:", group),
                      <div key={group.sectionId}>
                        <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                          {group.title}
                        </p>
                        <ul className="mt-1 space-y-0.5 text-xs text-gray-700">
                          {group.items.map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {/* 4. Table Presentation */}
                {activePresentation && (
                  <div className="flex items-start justify-between gap-2 border-t border-gray-100 pt-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                        Presentation
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-gray-800">
                        {activePresentation.title}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-gray-900">
                      {presentationPrice === 0
                        ? "Free"
                        : `$${presentationPrice.toFixed(2)}`}
                    </span>
                  </div>
                )}

                {/* 5. Optional Add-Ons (Bar, Table, Refreshments) */}
                {(resolvedSelectedAddOns.length > 0 ||
                  legacyActiveAddOns.length > 0) && (
                  <div className="space-y-2 border-t border-gray-100 pt-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Add-Ons
                    </p>
                    {resolvedSelectedAddOns.map((item) => (
                      <div key={item.optionId} className="space-y-0.5">
                        <div className="flex items-start justify-between gap-2 text-xs">
                          <span className="font-medium text-gray-800">
                            {item.optionTitle}
                            {item.quantity > 1 ? ` × ${item.quantity}` : ""}
                            {item.pricingType === "per_pax"
                              ? ` (${pax} pax)`
                              : ""}
                          </span>
                          <span className="font-semibold text-gray-900">
                            ${item.lineTotal.toFixed(2)}
                          </span>
                        </div>
                        {item.pickedDetails && (
                          <p className="border-l-2 border-gray-200 pl-2 text-[11px] text-gray-500">
                            {item.pickedDetails}
                          </p>
                        )}
                      </div>
                    ))}

                    {legacyActiveAddOns.map((item) => (
                      <div
                        key={item._id}
                        className="flex items-start justify-between gap-2 text-xs"
                      >
                        <span className="font-medium text-gray-800">
                          {item.name} × {item.quantity}
                        </span>
                        <span className="font-semibold text-gray-900">
                          ${item.lineTotal.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-between border-t border-gray-100 pt-2">
                  <dt className="text-gray-600">Subtotal</dt>
                  <dd className="font-medium">
                    ${preTaxSubtotal.toFixed(2)}
                  </dd>
                </div>
                {locationSurcharge.amount > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">{locationSurcharge.label}</dt>
                    <dd className="font-medium text-amber-700">
                      +${locationSurcharge.amount.toFixed(2)}
                    </dd>
                  </div>
                )}
                {yachtSurcharge > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">Yacht Delivery Surcharge</dt>
                    <dd className="font-medium text-amber-700">
                      +${yachtSurcharge.toFixed(2)}
                    </dd>
                  </div>
                )}
                {stairsSurcharge > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">
                      Stairs Surcharge ({effectiveStairFlights}{" "}
                      {effectiveStairFlights === 1 ? "flight" : "flights"})
                    </dt>
                    <dd className="font-medium text-amber-700">
                      +${stairsSurcharge.toFixed(2)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-gray-500">Delivery and Teardown</dt>
                  <dd className="font-medium">
                    ${deliveryFee.toFixed(2)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">Service Charge (10%)</dt>
                  <dd className="font-medium">
                    ${serviceCharge.toFixed(2)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">GST (9%)</dt>
                  <dd className="font-medium">${gstAmount.toFixed(2)}</dd>
                </div>
                {/* <div className="flex justify-between border-t border-gray-200 pt-3 text-base font-bold">
                  <dt>Total Payable</dt>
                  <dd>${grandTotal.toFixed(2)}</dd>
                </div> */}

                {/* 6. Grand Total */}
                <div className="border-t border-gray-200 pt-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-bold text-gray-900">
                      Estimated Total
                    </span>
                    <span className="text-xl font-extrabold text-black">
                      ${grandTotal.toFixed(2)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-gray-400">
                    Step {step} of 3 • Updates live as you customize
                  </p>
                </div>

                {/* Quick Step CTA inside Sidebar */}
                {step === 1 && (() => {
                  const missingParts: string[] = [];

                  const remainingPooled = pooledLimit - totalPooledSelected;
                  if (pooledChoiceSections.length > 0 && remainingPooled > 0) {
                    missingParts.push(`${remainingPooled} food item(s)`);
                  }

                  dedicatedChoiceSections.forEach((sec) => {
                    const remaining =
                      sec.selectLimit - (selectedBySection[sec._id]?.length || 0);
                    if (remaining > 0) {
                      missingParts.push(`${remaining} ${sec.title.toLowerCase()}`);
                    }
                  });

                  return (
                    <button
                      type="button"
                      disabled={!isStep1Complete}
                      onClick={() => setStep(2)}
                      className="mt-2 w-full cursor-pointer rounded-lg bg-black px-6 py-3 font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300"
                    >
                      {isStep1Complete
                        ? "Next: Presentation & Add-Ons →"
                        : !eventDate
                        ? "Select Event Date"
                        : isPastDate || activeBlackout
                        ? "Selected Date Unavailable"
                        : missingParts.length > 0
                        ? `Pick ${missingParts.join(" & ")}`
                        : "Complete Event Details"}
                    </button>
                  );
                })()}

                {step === 2 && (
                  <button
                    type="button"
                    disabled={!isStep2Complete}
                    onClick={() => setStep(3)}
                    className="w-full cursor-pointer rounded-lg bg-black py-2.5 text-xs font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300"
                  >
                    {isStep2Complete
                      ? "Next: Address & Payment →"
                      : "Select Table Presentation"}
                  </button>
                )}

                {/* Sidebar Step 3 CTA */}
                {step === 3 &&
                  (showLoggedInUI ? (
                    <button
                      type="button"
                      disabled={!isStep3AddressValid || loading}
                      onClick={() => handleProceedToPayment(false)}
                      className="w-full cursor-pointer rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
                    >
                      {loading
                        ? "Preparing Payment..."
                        : !isStep3AddressValid
                        ? step3BlockedLabel
                        : "Proceed to Payment →"}
                    </button>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleLoginAtStep3}
                        className="w-full cursor-pointer rounded-lg border border-black bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400"
                      >
                        {loading ? "Redirecting..." : "Log In & Pay"}
                      </button>
                      <button
                        type="button"
                        disabled={!isStep3AddressValid || loading}
                        onClick={() => handleProceedToPayment(true)}
                        className="w-full cursor-pointer rounded-lg bg-black px-4 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
                      >
                        {loading
                          ? "Creating Checkout..."
                          : !isStep3AddressValid
                          ? step3BlockedLabel
                          : "Pay as Guest →"}
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </aside>
        </div>
      ) : (
        /* =========================================================
            STEP 4: CONFIRMATION (LOCKED — NO BACKWARD NAVIGATION)
        ========================================================= */
        <div className="mx-auto max-w-2xl">
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-2xl font-bold text-white">
              ✓
            </div>
            <h2 className="mt-4 text-2xl font-bold text-gray-900">
              Catering Booking Confirmed
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-gray-600">
              Thank you! Your catering order has been received and a
              confirmation email with your event schedule has been sent.
            </p>

            {confirmedCheckoutId && (
              <div className="mt-4 inline-block rounded-lg border border-gray-200 bg-white px-4 py-2 text-xs text-gray-600">
                Booking Reference:{" "}
                <span className="font-mono font-semibold text-black">
                  {confirmedCheckoutId}
                </span>
              </div>
            )}

            {loyaltyAward?.awarded && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center">
                <p className="text-base font-semibold text-amber-900">
                  +{loyaltyAward.pointsEarned} Loyalty Points Earned!
                </p>
                <p className="mt-1 text-sm text-amber-800">
                  New Balance: <strong>{loyaltyAward.newBalance} pts</strong> (
                  {loyaltyAward.tier} Tier)
                </p>
              </div>
            )}

            <div className="mt-8 flex justify-center gap-3">
              {isLoggedIn && (
                <a
                href="/account"
                className="rounded-lg border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-900 transition hover:border-black"
              >
                View My Loyalty Points
              </a>
              )}
              <a
                href="/catering"
                className="rounded-lg bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-gray-800"
              >
                Back to Catering Menus
              </a>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}