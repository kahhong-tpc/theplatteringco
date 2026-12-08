// components/delivery-summary/CheckoutClient.tsx
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useDeliveryCart } from "@/context/DeliveryCartContext";
import { useAuth } from "@/context/AuthContext";
import { wixClient } from "@/lib/wixClient";
import { getLocationSurcharge } from "@/lib/locationSurcharge";
import { loginWithWixHostedAuth } from "@/lib/wix-auth";
import { calculateDeliveryPricing } from "@/lib/deliveryPricing";
import { getSavedDeliverySchedule } from "@/lib/deliverySchedule";
import DeliveryOrderSummary from "@/components/delivery-summary/DeliveryOrderSummary";

const WIX_STORES_APP_ID = "215238eb-22a5-4c36-9e7b-e7c08025e04e";
const DELIVERY_DRAFT_KEY = "delivery_checkout_draft";

const TIME_SLOTS = [
  "11:00 AM – 12:00 PM (Lunch)",
  "12:00 PM – 1:00 PM (Lunch)",
  "5:30 PM – 6:30 PM (Dinner)",
  "6:30 PM – 7:30 PM (Dinner)",
];

export default function CheckoutClient() {
  const { items, clearCart, isLoaded } = useDeliveryCart();
  const { isLoggedIn, member } = useAuth();

  const [step, setStep] = useState<3 | 4>(3);
  const [confirmedCheckoutId, setConfirmedCheckoutId] = useState<string | null>(
    null
  );
  const [hasMounted, setHasMounted] = useState(false);

  // Earliest selectable date = tomorrow in Singapore UTC+8
  const minSelectableDate = useMemo(() => {
    const sgTodayStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Singapore",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const [y, m, d] = sgTodayStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  }, []);

  // Group 1 - Delivery Schedule & Address
  const [deliveryDate, setDeliveryDate] = useState<string>(minSelectableDate);
  const [timeSlot, setTimeSlot] = useState<string>(TIME_SLOTS[0]);
  const [postalCode, setPostalCode] = useState<string>("");
  const [addressLine1, setAddressLine1] = useState<string>("");
  const [buildingName, setBuildingName] = useState<string>("");
  const [unitNumber, setUnitNumber] = useState<string>("");

  // Group 2 - Site Contacts
  const [contact1Title, setContact1Title] = useState<string>("Mr");
  const [contactName, setContactName] = useState<string>("");
  const [contactEmail, setContactEmail] = useState<string>("");
  const [contact1CountryCode, setContact1CountryCode] = useState<string>("+65");
  const [contactPhone, setContactPhone] = useState<string>("");

  const [contact2Title, setContact2Title] = useState<string>("Mr");
  const [contact2Name, setContact2Name] = useState<string>("");
  const [contact2CountryCode, setContact2CountryCode] = useState<string>("+65");
  const [contact2Phone, setContact2Phone] = useState<string>("");
  const [deliveryNotes, setDeliveryNotes] = useState<string>("");

  // Group 3 - Billing
  const [billingSameAsDelivery, setBillingSameAsDelivery] =
    useState<boolean>(true);
  const [billingPostalCode, setBillingPostalCode] = useState<string>("");
  const [billingAddressLine1, setBillingAddressLine1] = useState<string>("");
  const [billingBuildingName, setBillingBuildingName] = useState<string>("");
  const [billingUnitNumber, setBillingUnitNumber] = useState<string>("");

  // Group 4 - Payment Method
  const [paymentMethod, setPaymentMethod] = useState<"card" | "paynow">("card");

  // Postal Lookup & Checkout Status
  const [lookingUpPostal, setLookingUpPostal] = useState<boolean>(false);
  const [postalError, setPostalError] = useState<string>("");
  const [postalCoords, setPostalCoords] = useState<{
    latitude?: string;
    longitude?: string;
    address?: string;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<string>("");

  // Step 4 Loyalty Award Feedback
  const [loyaltyAward, setLoyaltyAward] = useState<{
    awarded: boolean;
    pointsEarned?: number;
    newBalance?: number;
    tier?: string;
  } | null>(null);

  useEffect(() => {
    setHasMounted(true);
    const saved = getSavedDeliverySchedule();
    if (saved.deliveryDate && saved.deliveryDate >= minSelectableDate) {
      setDeliveryDate(saved.deliveryDate);
    }
  }, [minSelectableDate]);

  const showLoggedInUI = hasMounted && isLoggedIn;

  // Auto-fill from logged-in Wix member profile
  useEffect(() => {
    if (!member) return;
    const fullName = `${member.firstName || ""} ${member.lastName || ""}`.trim();
    if (!contactName && fullName) setContactName(fullName);
    if (!contactEmail && member.email) setContactEmail(member.email);
    if (!contactPhone && member.phone) setContactPhone(member.phone);

    if (member.defaultAddress) {
      if (!postalCode && member.defaultAddress.postalCode) {
        setPostalCode(member.defaultAddress.postalCode);
      }
      if (!addressLine1 && member.defaultAddress.addressLine1) {
        setAddressLine1(member.defaultAddress.addressLine1);
      }
      if (!unitNumber && member.defaultAddress.unitNumber) {
        setUnitNumber(member.defaultAddress.unitNumber);
      }
    }
  }, [member]);

  // Handle Step 4 return or OAuth login return (?step=3)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const stepParam = params.get("step");

    if (stepParam === "4") {
      setStep(4);
      setConfirmedCheckoutId(params.get("checkoutId"));
      return;
    }

    if (stepParam === "3") {
      const savedDraft = sessionStorage.getItem(DELIVERY_DRAFT_KEY);
      if (savedDraft) {
        try {
          const draft = JSON.parse(savedDraft);
          if (draft.deliveryDate) setDeliveryDate(draft.deliveryDate);
          if (draft.timeSlot) setTimeSlot(draft.timeSlot);
          if (draft.postalCode) setPostalCode(draft.postalCode);
          if (draft.addressLine1) setAddressLine1(draft.addressLine1);
          if (draft.buildingName) setBuildingName(draft.buildingName);
          if (draft.unitNumber) setUnitNumber(draft.unitNumber);
          if (draft.contact1Title) setContact1Title(draft.contact1Title);
          if (draft.contactName) setContactName(draft.contactName);
          if (draft.contactEmail) setContactEmail(draft.contactEmail);
          if (draft.contact1CountryCode) {
            setContact1CountryCode(draft.contact1CountryCode);
          }
          if (draft.contactPhone) setContactPhone(draft.contactPhone);
          if (draft.contact2Title) setContact2Title(draft.contact2Title);
          if (draft.contact2Name) setContact2Name(draft.contact2Name);
          if (draft.contact2CountryCode) {
            setContact2CountryCode(draft.contact2CountryCode);
          }
          if (draft.contact2Phone) setContact2Phone(draft.contact2Phone);
          if (draft.deliveryNotes) setDeliveryNotes(draft.deliveryNotes);
          if (typeof draft.billingSameAsDelivery === "boolean") {
            setBillingSameAsDelivery(draft.billingSameAsDelivery);
          }
          if (draft.billingPostalCode) {
            setBillingPostalCode(draft.billingPostalCode);
          }
          if (draft.billingAddressLine1) {
            setBillingAddressLine1(draft.billingAddressLine1);
          }
          if (draft.billingBuildingName) {
            setBillingBuildingName(draft.billingBuildingName);
          }
          if (draft.billingUnitNumber) {
            setBillingUnitNumber(draft.billingUnitNumber);
          }
          if (draft.paymentMethod) setPaymentMethod(draft.paymentMethod);
        } catch {
          sessionStorage.removeItem(DELIVERY_DRAFT_KEY);
        }
      }
      setStep(3);
    }
  }, []);

  // Finalize Step 4: Clear Cart & Award Loyalty
  const step4ProcessedRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const currentStep = params.get("step");
    const checkoutId = params.get("checkoutId");
    const urlTotal = Number(params.get("total") || 0);

    if (currentStep !== "4" || !checkoutId) return;

    let draft: any = {};
    try {
      const raw = sessionStorage.getItem(DELIVERY_DRAFT_KEY);
      if (raw) draft = JSON.parse(raw);
    } catch {}

    const resolvedMemberId = String(member?._id || draft.memberId || "").trim();
    if (isLoggedIn && !resolvedMemberId) return;

    if (step4ProcessedRef.current === checkoutId) return;
    step4ProcessedRef.current = checkoutId;

    clearCart();

    const finalName =
      draft.contactName ||
      contactName ||
      `${member?.firstName || ""} ${member?.lastName || ""}`.trim();
    const finalEmail =
      draft.contactEmail || contactEmail || member?.email || "";
    const finalTotal = Number(draft.grandTotal || urlTotal || 0);

    async function finalizeStep4() {
      let earnedPoints = 0;

      if ((isLoggedIn || Boolean(resolvedMemberId)) && finalTotal > 0) {
        try {
          const loyaltyRes = await fetch("/api/loyalty/award", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              checkoutId,
              orderType: "Delivery",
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
          }
        } catch (err) {
          console.error("Loyalty award error:", err);
        }
      }

      // Persist Delivery Order to Wix CMS + generate & upload Quotation, Invoice & Receipt PDFs
      if (finalEmail) {
        try {
          await fetch("/api/orders", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderType: "DELIVERY",
              checkoutId,
              orderId: checkoutId,
              memberId: resolvedMemberId,
              customerName: draft.formattedContact1Name || finalName,
              customerEmail: finalEmail,
              customerPhone: draft.formattedContact1Phone || contactPhone,
              contact2Name: draft.formattedContact2Name || "",
              contact2Phone: draft.formattedContact2Phone || "",
              deliveryNotes: draft.deliveryNotes || "",
              deliveryAddress: draft.fullDeliveryAddress || "",
              billingAddress: draft.fullBillingAddress || "",
              deliveryDate: draft.deliveryDate || "",
              timeSlot: draft.timeSlot || "",
              items: Array.isArray(draft.items) ? draft.items : [],
              subtotal: Number(draft.subtotal || 0),
              deliveryFee: Number(draft.deliveryFee || 0),
              serviceCharge: Number(draft.serviceCharge || 0),
              gstAmount: Number(draft.gstAmount || 0),
              grandTotal: finalTotal,
              pointsEarned: earnedPoints,
              paymentMethod:
                draft.paymentMethod === "paynow" ? "PayNow" : "Credit Card",
            }),
          });
        } catch (err) {
          console.error("Delivery order recording error:", err);
        }
      }

      sessionStorage.removeItem(DELIVERY_DRAFT_KEY);
    }

    finalizeStep4();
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

        if (data.streetAddress) setAddressLine1(data.streetAddress);
        if (data.building) setBuildingName(data.building);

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

  // Unified Pricing Calculations via lib/deliveryPricing.ts
  const itemsSubtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  const locationSurcharge = useMemo(
    () => getLocationSurcharge(postalCode, postalCoords || undefined),
    [postalCode, postalCoords]
  );

  const {
    totalDeliveryFee,
    serviceCharge,
    gstAmount,
    grandTotal,
  } = useMemo(
    () => calculateDeliveryPricing(itemsSubtotal, locationSurcharge.amount),
    [itemsSubtotal, locationSurcharge.amount]
  );

  // Synced Billing Values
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

  // Missing Fields Tracker
  const missingFields = useMemo(() => {
    const missing: string[] = [];

    if (!deliveryDate || deliveryDate < minSelectableDate) {
      missing.push("Delivery Date");
    }
    if (postalCode.trim().length !== 6) missing.push("Delivery Postal Code");
    if (!addressLine1.trim()) missing.push("Street Address");
    if (!contactName.trim()) missing.push("Contact 1 Name");
    if (contactPhone.trim().length < 8) missing.push("Contact 1 Mobile");
    if (!contactEmail.includes("@")) missing.push("Email Address");

    if (!billingSameAsDelivery) {
      if (billingPostalCode.trim().length !== 6) {
        missing.push("Billing Postal Code");
      }
      if (!billingAddressLine1.trim()) {
        missing.push("Billing Street Address");
      }
    }

    return missing;
  }, [
    deliveryDate,
    minSelectableDate,
    postalCode,
    addressLine1,
    contactName,
    contactPhone,
    contactEmail,
    billingSameAsDelivery,
    billingPostalCode,
    billingAddressLine1,
  ]);

  const isFormValid = missingFields.length === 0;
  const blockedLabel =
    missingFields.length > 0
      ? `Complete ${missingFields.slice(0, 2).join(", ")}${
          missingFields.length > 2 ? ` (+${missingFields.length - 2} more)` : ""
        }`
      : "";

  const saveDraftToSession = () => {
    const formattedContact1Name =
      `${contact1Title} ${contactName.trim()}`.trim();
    const formattedContact1Phone = `${contact1CountryCode}${contactPhone
      .trim()
      .replace(/^0+/, "")}`;
    const formattedContact2Name = contact2Name.trim()
      ? `${contact2Title} ${contact2Name.trim()}`.trim()
      : "";
    const formattedContact2Phone = contact2Phone.trim()
      ? `${contact2CountryCode}${contact2Phone.trim().replace(/^0+/, "")}`
      : "";

    const fullDeliveryAddress = [
      addressLine1.trim(),
      buildingName.trim(),
      unitNumber.trim(),
      postalCode.trim() ? `Singapore ${postalCode.trim()}` : "",
    ]
      .filter(Boolean)
      .join(", ");

    const fullBillingAddress = billingSameAsDelivery
      ? fullDeliveryAddress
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

    sessionStorage.setItem(
      DELIVERY_DRAFT_KEY,
      JSON.stringify({
        memberId: member?._id || "",
        deliveryDate,
        timeSlot,
        postalCode,
        addressLine1,
        buildingName,
        unitNumber,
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
        formattedContact1Name,
        formattedContact1Phone,
        formattedContact2Name,
        formattedContact2Phone,
        fullDeliveryAddress,
        fullBillingAddress,
        paymentMethod,
        items: items.map((item) => ({
          name: item.name,
          variantTitle:
            "variantTitle" in item ? (item as any).variantTitle : undefined,
          choices: "choices" in item ? (item as any).choices : undefined,
          quantity: item.quantity,
          unitPrice: item.price,
          lineTotal: Number((item.price * item.quantity).toFixed(2)),
        })),
        subtotal: itemsSubtotal,
        deliveryFee: totalDeliveryFee,
        serviceCharge,
        gstAmount,
        grandTotal,
      })
    );
  };

  const handleLoginAtCheckout = async () => {
    setLoading(true);
    setCheckoutError("");

    try {
      const returnUrl = new URL(window.location.href);
      returnUrl.searchParams.set("step", "3");
      const relativeReturnPath = `${returnUrl.pathname}${returnUrl.search}`;

      saveDraftToSession();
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

  const handleProceedToPayment = async (asGuest: boolean) => {
    if (!isFormValid || items.length === 0) return;
    setLoading(true);
    setCheckoutError("");

    try {
      // 1. Trigger Wix Member OAuth Login if user clicked "Log In & Pay"
      if (!asGuest && !isLoggedIn && !wixClient.auth.loggedIn()) {
        const returnUrl = new URL(window.location.href);
        returnUrl.searchParams.set("step", "3");
        const relativeReturnPath = `${returnUrl.pathname}${returnUrl.search}`;

        saveDraftToSession();
        sessionStorage.setItem("oauth_return_to", relativeReturnPath);
        await loginWithWixHostedAuth(relativeReturnPath);
        return;
      }

      // Ensure guest visitor tokens exist before calling cartV2
      if (!wixClient.auth.loggedIn()) {
        const currentTokens = wixClient.auth.getTokens();
        if (!currentTokens?.accessToken?.value) {
          const tokens = await wixClient.auth.generateVisitorTokens();
          wixClient.auth.setTokens(tokens);
        }
      }

      // 2. Map Delivery Cart items (splitting `${productId}__${variantId}` composite IDs)
      const lineItems: any[] = items.map((item) => {
        const [catalogItemId, rawVariantId] = String(item.productId).split("__");
        const hasRealVariantId =
          Boolean(rawVariantId) && !rawVariantId.startsWith("choice_");
        const choices =
          "choices" in item &&
          item.choices &&
          Object.keys(item.choices).length > 0
            ? item.choices
            : undefined;

        return {
          catalogReference: {
            appId: WIX_STORES_APP_ID,
            catalogItemId,
            ...(hasRealVariantId
              ? { options: { variantId: rawVariantId } }
              : choices
              ? { options: { choices } }
              : {}),
          },
          quantity: item.quantity,
        };
      });

      // 3. Add Delivery Fee + Location Surcharge + Service Charge + GST via $1 & $0.01 custom catalog items
      const customDollarProductId =
        process.env.NEXT_PUBLIC_WIX_CUSTOM_DOLLAR_PRODUCT_ID;
      const customCentProductId =
        process.env.NEXT_PUBLIC_WIX_CUSTOM_ADDON_PRODUCT_ID;

      const extraCents = Math.round(
        (totalDeliveryFee + serviceCharge + gstAmount) * 100
      );
      const wholeDollars = Math.floor(extraCents / 100);
      const remainingCents = extraCents % 100;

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

      const formattedContact1Name =
        `${contact1Title} ${contactName.trim()}`.trim();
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

      // 4. Create Wix Cart V2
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
      saveDraftToSession();

      const successUrl = new URL(
        window.location.origin + window.location.pathname
      );
      successUrl.searchParams.set("step", "4");
      successUrl.searchParams.set("checkoutId", createdCart._id);
      successUrl.searchParams.set("total", exactCheckoutTotal);

      const returnUrl = new URL(window.location.href);
      returnUrl.searchParams.set("step", "4");
      returnUrl.searchParams.set("checkoutId", createdCart._id);
      returnUrl.searchParams.set("total", exactCheckoutTotal);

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

  // =========================================================
  // STEP 4: CONFIRMATION SCREEN
  // =========================================================
  if (step === 4) {
    return (
      <div className="mx-auto max-w-2xl">
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-2xl font-bold text-white">
            ✓
          </div>
          <h2 className="mt-4 text-2xl font-bold text-gray-900">
            Delivery Order Confirmed
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-gray-600">
            Thank you! Your delivery order has been received and a confirmation
            email with your schedule has been sent.
          </p>

          {confirmedCheckoutId && (
            <div className="mt-4 inline-block rounded-lg border border-gray-200 bg-white px-4 py-2 text-xs text-gray-600">
              Order Reference:{" "}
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
              <Link
                href="/account"
                className="rounded-lg border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-900 transition hover:border-black"
              >
                View My Loyalty Points
              </Link>
            )}
            <Link
              href="/delivery"
              className="rounded-lg bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-gray-800"
            >
              Back to Delivery Menu
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center shadow-sm">
        <p className="text-sm text-gray-500">Loading your bag...</p>
      </div>
    );
  }

  // Empty Cart Guard
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center shadow-sm">
        <h2 className="text-xl font-semibold text-gray-900">
          Your bag is empty
        </h2>
        <p className="mt-2 text-sm text-gray-500">
          Add items from the delivery menu before proceeding to checkout.
        </p>
        <Link
          href="/delivery"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-gray-800"
        >
          Browse Delivery Menu
        </Link>
      </div>
    );
  }

  // =========================================================
  // STEP 3: DELIVERY, SITE CONTACTS, BILLING & PAYMENT METHOD
  // =========================================================
  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      {/* LEFT COLUMN: 8 of 12 cols */}
      <div className="space-y-6 lg:col-span-8">
        {/* GROUP 1 - DELIVERY */}
        <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="border-b border-gray-100 pb-3">
            <h2 className="text-xl font-bold text-gray-900">1. Delivery</h2>
            <p className="mt-1 text-sm text-gray-600">
              Choose your delivery slot and destination address in Singapore.
            </p>
          </div>

          {/* Delivery Date & Time Slot */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-gray-700">
                Delivery Date *
              </label>
              <input
                type="date"
                required
                min={minSelectableDate}
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700">
                Delivery Time Slot *
              </label>
              <select
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-black focus:outline-none"
              >
                {TIME_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Postal Code* */}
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
                setPostalCode(e.target.value.replace(/\D/g, "").slice(0, 6))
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

          {/* Street Address* */}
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

          {/* Building & Unit or Room */}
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
                placeholder="e.g. #12-01"
                value={unitNumber}
                onChange={(e) => setUnitNumber(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* GROUP 2 - SITE CONTACTS */}
        <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="border-b border-gray-100 pb-3">
            <h2 className="text-xl font-bold text-gray-900">
              2. Recipient Contacts
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              Primary and backup points of contact on the delivery day.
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
                  onChange={(e) => setContact1CountryCode(e.target.value)}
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

          {/* Email Address* */}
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
                  onChange={(e) => setContact2CountryCode(e.target.value)}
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
              placeholder="Gate code, reception drop-off instructions, or dietary notes..."
              value={deliveryNotes}
              onChange={(e) => setDeliveryNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-black focus:outline-none"
            />
          </div>
        </section>

        {/* GROUP 3 - BILLING */}
        <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="border-b border-gray-100 pb-3">
            <h2 className="text-xl font-bold text-gray-900">3. Billing</h2>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-gray-800">
            <input
              type="checkbox"
              checked={billingSameAsDelivery}
              onChange={(e) => {
                const checked = e.target.checked;
                setBillingSameAsDelivery(checked);
                if (!checked) {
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

          <div className="space-y-4 pt-1">
            <div>
              <label className="block text-sm font-medium text-gray-700">
                Postal code *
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
                onChange={(e) => setBillingAddressLine1(e.target.value)}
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
                  onChange={(e) => setBillingBuildingName(e.target.value)}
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
                  onChange={(e) => setBillingUnitNumber(e.target.value)}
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
              <span className="text-sm font-bold text-gray-900">Card</span>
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
              <span className="text-sm font-bold text-gray-900">PayNow</span>
              <span className="mt-1 text-xs text-gray-500">
                Scan a QR code with your banking app
              </span>
            </button>
          </div>
        </section>

        {/* FOOTER NAVIGATION & CHECKOUT ACTIONS */}
        <section className="rounded-2xl bg-gray-50 p-6">
          {checkoutError && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {checkoutError}
            </div>
          )}

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <Link
              href="/delivery"
              className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-xs font-semibold text-gray-800 hover:border-black"
            >
              ← Back to Menu
            </Link>

            {showLoggedInUI ? (
              <button
                type="button"
                disabled={!isFormValid || loading}
                onClick={() => handleProceedToPayment(false)}
                className="cursor-pointer rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
              >
                {loading
                  ? "Preparing Payment..."
                  : !isFormValid
                  ? blockedLabel
                  : "Proceed to Payment →"}
              </button>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleLoginAtCheckout}
                  className="cursor-pointer rounded-lg border border-black bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400"
                >
                  {loading ? "Redirecting..." : "Log In & Pay"}
                </button>
                <button
                  type="button"
                  disabled={!isFormValid || loading}
                  onClick={() => handleProceedToPayment(true)}
                  className="cursor-pointer rounded-lg bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
                >
                  {loading
                    ? "Creating Checkout..."
                    : !isFormValid
                    ? blockedLabel
                    : "Pay as Guest →"}
                </button>
              </div>
            )}
          </div>

          {!isFormValid && (
            <p className="mt-3 text-right text-xs text-gray-500">
              Fill in all required (*) contact and delivery fields above to
              enable payment.
            </p>
          )}
        </section>
      </div>

      {/* RIGHT COLUMN: Shared Sticky Order Summary (4 of 12 cols) */}
      <div className="lg:col-span-4">
        <DeliveryOrderSummary
          mode="checkout"
          locationSurcharge={locationSurcharge}
          footerSlot={
            showLoggedInUI ? (
              <button
                type="button"
                disabled={!isFormValid || loading}
                onClick={() => handleProceedToPayment(false)}
                className="w-full cursor-pointer rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
              >
                {loading
                  ? "Preparing Payment..."
                  : !isFormValid
                  ? blockedLabel
                  : "Proceed to Payment →"}
              </button>
            ) : (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleLoginAtCheckout}
                  className="w-full cursor-pointer rounded-xl border border-black bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400"
                >
                  {loading ? "Redirecting..." : "Log In & Pay"}
                </button>
                <button
                  type="button"
                  disabled={!isFormValid || loading}
                  onClick={() => handleProceedToPayment(true)}
                  className="w-full cursor-pointer rounded-xl bg-black px-4 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
                >
                  {loading
                    ? "Creating Checkout..."
                    : !isFormValid
                    ? blockedLabel
                    : "Pay as Guest →"}
                </button>
              </div>
            )
          }
        />
      </div>
    </div>
  );
}