// components/delivery-summary/DeliveryOrderSummary.tsx
"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeliveryCart } from "@/context/DeliveryCartContext";
import {
  getSavedDeliverySchedule,
  saveDeliverySchedule,
  DELIVERY_SCHEDULE_UPDATED_EVENT,
} from "@/lib/deliverySchedule";
import {
  calculateDeliveryPricing,
  FREE_DELIVERY_THRESHOLD,
} from "@/lib/deliveryPricing";
import { BinIcon } from "@/components/ui/Icons";

export interface DeliveryOrderSummaryProps {
  mode?: "catalog" | "checkout";
  locationSurcharge?: { amount: number; label: string };
  isSelfPickup?: boolean;
  footerSlot?: React.ReactNode;
}

export default function DeliveryOrderSummary({
  mode = "catalog",
  locationSurcharge,
  isSelfPickup = false,
  footerSlot,
}: DeliveryOrderSummaryProps) {
  const router = useRouter();
  const {
    items,
    totalQuantity,
    subtotal,
    stepUpQuantity,
    stepDownQuantity,
    removeItem,
  } = useDeliveryCart();

  const [errorMsg, setErrorMsg] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [deliveryTime, setDeliveryTime] = useState("12:00");

  const syncSchedule = useCallback(() => {
    const saved = getSavedDeliverySchedule();
    setDeliveryDate(saved.deliveryDate);
    setDeliveryTime(saved.deliveryTime || "12:00");
  }, []);

  useEffect(() => {
    syncSchedule();
    window.addEventListener(DELIVERY_SCHEDULE_UPDATED_EVENT, syncSchedule);
    return () => {
      window.removeEventListener(DELIVERY_SCHEDULE_UPDATED_EVENT, syncSchedule);
    };
  }, [syncSchedule]);

  const surchargeAmount = isSelfPickup ? 0 : (locationSurcharge?.amount ?? 0);

  const pricing = useMemo(
    () => calculateDeliveryPricing(subtotal, surchargeAmount, isSelfPickup),
    [subtotal, surchargeAmount, isSelfPickup]
  );

  function handleProceedToCheckout() {
    if (!deliveryDate) {
      setErrorMsg("Please select a delivery date first.");
      return;
    }
    if (items.length === 0) {
      setErrorMsg("Your delivery cart is empty.");
      return;
    }

    setErrorMsg("");
    router.push("/delivery/checkout");
  }

  const isCheckout = mode === "checkout";

  return (
    <aside className="sticky top-6 rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-neutral-900">
            Order Summary
          </h2>
          {isCheckout && (
            <Link
              href="/delivery"
              className="text-xs font-medium text-neutral-500 underline hover:text-neutral-900"
            >
              Edit
            </Link>
          )}
        </div>
        <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
          {totalQuantity} {totalQuantity === 1 ? "item" : "items"}
        </span>
      </div>

      {/* Synced Delivery Date & Time Preview (shown on catalog; checkout has its own schedule inputs) */}
      {!isCheckout && (
        <div className="mt-4 rounded-xl bg-neutral-50 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-neutral-700">
              Delivery Schedule
            </span>
            {!deliveryDate && (
              <span className="font-medium text-amber-700">Not selected</span>
            )}
          </div>
          {deliveryDate ? (
            <p className="mt-1 font-medium text-neutral-900">
              {new Date(`${deliveryDate}T00:00:00`).toLocaleDateString()}
              {deliveryTime ? ` at ${deliveryTime}` : ""}
            </p>
          ) : (
            <p className="mt-1 text-neutral-500">
              Select your delivery date and time at the top of the menu.
            </p>
          )}
        </div>
      )}

      {/* Line Items */}
      <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto py-2">
     {items.map((item) => {
       const itemMinQty = Math.max(1, item.minOrderQty || 1);
       const itemStep = Math.max(1, item.qtyStep || 1);

       return (
         <li
           key={item.productId}
           className="flex items-start justify-between gap-3 py-3 text-sm"
         >
           <div className="min-w-0 flex-1">
             <p className="font-medium text-neutral-900">
               {isCheckout ? `${item.quantity} × ${item.name}` : item.name}
             </p>
             {item.optionLabel && (
               <p className="text-xs text-neutral-500">{item.optionLabel}</p>
             )}
             {(itemMinQty > 1 || itemStep > 1) && (
               <p className="text-xs font-medium text-amber-700">
                 {itemMinQty > 1 ? `Min. ${itemMinQty}` : ""}
                 {itemMinQty > 1 && itemStep > 1 ? " • " : ""}
                 {itemStep > 1 ? `Step of ${itemStep}` : ""}
               </p>
             )}
             {!isCheckout && (
               <>
                 <p className="text-xs text-neutral-500">
                   S${item.price.toFixed(2)} each
                 </p>
                 <div className="mt-2 flex items-center gap-2">
                   <div className="inline-flex items-center rounded-lg border border-neutral-200">
                     <button
                       type="button"
                       disabled={item.quantity <= itemMinQty}
                       onClick={() => stepDownQuantity(item.productId)}
                       className="cursor-pointer px-2 py-0.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
                       aria-label={`Decrease quantity of ${item.name}`}
                     >
                       −
                     </button>
                     <span className="px-2.5 text-xs font-medium text-neutral-900">
                       {item.quantity}
                     </span>
                     <button
                       type="button"
                       onClick={() => stepUpQuantity(item.productId)}
                       className="cursor-pointer px-2 py-0.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                       aria-label={`Increase quantity of ${item.name}`}
                     >
                       +
                     </button>
                   </div>

                   <button
                     type="button"
                     onClick={() => removeItem(item.productId)}
                     aria-label={`Remove ${item.name}`}
                     title="Remove item"
                     className="cursor-pointer rounded-lg border border-neutral-200 p-1 text-neutral-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                   >
                     <BinIcon size={14} />
                   </button>
                 </div>
               </>
             )}
           </div>

           <p className="shrink-0 font-semibold text-neutral-900">
             S${(item.price * item.quantity).toFixed(2)}
           </p>
         </li>
       );
     })}
   </ul>

      {/* Fallback date input if customer landed directly on /delivery/[slug] */}
      {!isCheckout && !deliveryDate && (
        <div className="border-t border-neutral-200 pt-4">
          <label className="block text-xs font-medium text-neutral-700">
            Delivery Date
          </label>
          <input
            type="date"
            min={new Date().toISOString().slice(0, 10)}
            value={deliveryDate}
            onChange={(e) => {
              const nextDate = e.target.value;
              setDeliveryDate(nextDate);
              saveDeliverySchedule({
                deliveryDate: nextDate,
                deliveryTime,
              });
            }}
            className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm text-neutral-900"
          />
        </div>
      )}

      {/* Fee & Tax Breakdown */}
      <div className="mt-4 space-y-2 border-t border-neutral-200 pt-4 text-sm">
        <div className="flex items-center justify-between text-neutral-700">
          <span>Subtotal</span>
          <span className="font-medium text-neutral-900">
            S${subtotal.toFixed(2)}
          </span>
        </div>

        {!isSelfPickup && (
          <>
            <div className="flex items-center justify-between text-neutral-700">
              <span>Standard Delivery</span>
              {pricing.isFreeStandardDelivery && !pricing.isEmpty ? (
                <span className="font-medium text-emerald-700">Complimentary</span>
              ) : (
                <span className="font-medium text-neutral-900">
                  {pricing.isEmpty
                    ? "S$0.00"
                    : `S$${pricing.standardDeliveryFee.toFixed(2)}`}
                </span>
              )}
            </div>

            {surchargeAmount > 0 && (
              <div className="flex items-center justify-between text-neutral-700">
                <span>{locationSurcharge?.label || "Location Surcharge"}</span>
                <span className="font-medium text-amber-700">
                  +S${surchargeAmount.toFixed(2)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-neutral-700">
              <span>Service Charge (10%)</span>
              <span className="font-medium text-neutral-900">
                S${pricing.serviceCharge.toFixed(2)}
              </span>
            </div>
          </>
        )}

        <div className="flex items-center justify-between text-neutral-700">
          <span>GST (9%)</span>
          <span className="font-medium text-neutral-900">
            S${pricing.gstAmount.toFixed(2)}
          </span>
        </div>

        {!isSelfPickup && (
          <p className="pt-1 text-xs text-neutral-500">
            {pricing.isEmpty
              ? `Delivery is complimentary from S$${FREE_DELIVERY_THRESHOLD}.`
              : pricing.isFreeStandardDelivery
              ? "You've unlocked complimentary standard delivery!"
              : `S$${pricing.amountToFreeDelivery.toFixed(2)} more for complimentary standard delivery.`}
          </p>
        )}

        <div className="flex items-center justify-between border-t border-neutral-200 pt-2.5 text-base font-semibold text-neutral-900">
          <span>Total</span>
          <span>S${pricing.grandTotal.toFixed(2)}</span>
        </div>

        {errorMsg && (
          <p className="pt-1 text-xs font-medium text-red-600">{errorMsg}</p>
        )}

        {/* Footer CTA: Custom slot for checkout, default Proceed button for catalog */}
        {footerSlot ? (
          <div className="pt-2">{footerSlot}</div>
        ) : items.length === 0 ? (
          <button
            type="button"
            disabled
            className="mt-3 w-full cursor-not-allowed rounded-xl bg-gray-300 px-4 py-3 text-sm font-semibold text-white"
          >
            Your bag is empty →
          </button>
        ) : (
          <button
            type="button"
            onClick={handleProceedToCheckout}
            className="mt-3 w-full cursor-pointer rounded-xl bg-neutral-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800"
          >
            Proceed to Checkout →
          </button>
        )}
      </div>
    </aside>
  );
}