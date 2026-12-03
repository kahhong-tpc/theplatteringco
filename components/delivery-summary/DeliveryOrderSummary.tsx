// components/delivery-summary/DeliveryOrderSummary.tsx
"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useDeliveryCart } from "@/context/DeliveryCartContext";
import {
  getSavedDeliverySchedule,
  saveDeliverySchedule,
  DELIVERY_SCHEDULE_UPDATED_EVENT,
} from "@/lib/deliverySchedule";

const FREE_DELIVERY_THRESHOLD = 380;
const STANDARD_DELIVERY_FEE = 50;
const SERVICE_CHARGE_RATE = 0.1;
const GST_RATE = 0.09;

export default function DeliveryOrderSummary() {
  const router = useRouter();
  const { items, totalQuantity, subtotal, updateQuantity } = useDeliveryCart();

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

  const pricing = useMemo(() => {
    const isEmpty = items.length === 0;
    const isFreeDelivery = !isEmpty && subtotal >= FREE_DELIVERY_THRESHOLD;
    const deliveryFee = isEmpty || isFreeDelivery ? 0 : STANDARD_DELIVERY_FEE;
    const amountToFreeDelivery = Math.max(
      0,
      Number((FREE_DELIVERY_THRESHOLD - subtotal).toFixed(2))
    );
    const serviceCharge = Number((subtotal * SERVICE_CHARGE_RATE).toFixed(2));
    const gst = Number(
      ((subtotal + deliveryFee + serviceCharge) * GST_RATE).toFixed(2)
    );
    const total = Number(
      (subtotal + deliveryFee + serviceCharge + gst).toFixed(2)
    );

    return {
      isEmpty,
      isFreeDelivery,
      deliveryFee,
      amountToFreeDelivery,
      serviceCharge,
      gst,
      total,
    };
  }, [items.length, subtotal]);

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

  return (
    <aside className="sticky top-6 rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
        <h2 className="text-lg font-semibold text-neutral-900">
          Order Summary
        </h2>
        <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
          {totalQuantity} {totalQuantity === 1 ? "item" : "items"}
        </span>
      </div>

      {/* Synced Delivery Date & Time Preview */}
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

      
        <>
          <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto py-2">
            {items.map((item) => (
              <li
                key={item.productId}
                className="flex items-start justify-between gap-3 py-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-neutral-900">
                    {item.name}
                  </p>
                  <p className="text-xs text-neutral-500">
                    S${item.price.toFixed(2)} each
                  </p>

                  <div className="mt-2 inline-flex items-center rounded-lg border border-neutral-200">
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(item.productId, item.quantity - 1)
                      }
                      className="cursor-pointer px-2 py-0.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                      aria-label={`Decrease quantity of ${item.name}`}
                    >
                      −
                    </button>
                    <span className="px-2.5 text-xs font-medium text-neutral-900">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(item.productId, item.quantity + 1)
                      }
                      className="cursor-pointer px-2 py-0.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                      aria-label={`Increase quantity of ${item.name}`}
                    >
                      +
                    </button>
                  </div>
                </div>

                <p className="font-semibold text-neutral-900">
                  S${(item.price * item.quantity).toFixed(2)}
                </p>
              </li>
            ))}
          </ul>

          {/* Fallback date input if customer landed directly on /delivery/[slug] */}
          {!deliveryDate && (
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

            <div className="flex items-center justify-between text-neutral-700">
              <span>Delivery</span>
              
              {pricing.isFreeDelivery ? (
                <span className="font-medium text-emerald-700">Complimentary</span>
              ) : (
                <span className="font-medium text-neutral-900">
                  {pricing.isEmpty ? "S$0.00" : `S$${pricing.deliveryFee.toFixed(2)}`}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-neutral-700">
              <span>Service Charge (10%)</span>
              <span className="font-medium text-neutral-900">
                S${pricing.serviceCharge.toFixed(2)}
              </span>
            </div>

            <div className="flex items-center justify-between text-neutral-700">
              <span>GST (9%)</span>
              <span className="font-medium text-neutral-900">
                S${pricing.gst.toFixed(2)}
              </span>
            </div>
            <p className="pt-2x text-xs text-neutral-500">
              {pricing.isEmpty
                ? "Delivery is complimentary from S$380."
                : pricing.isFreeDelivery
                ? "You've unlocked complimentary delivery!"
                : `S$${pricing.amountToFreeDelivery.toFixed(2)} more for complimentary delivery.`}
            </p>

            <div className="flex items-center justify-between border-t border-neutral-200 pt-2.5 text-base font-semibold text-neutral-900">
              <span>Total</span>
              <span>S${pricing.total.toFixed(2)}</span>
            </div>

            {errorMsg && (
              <p className="pt-1 text-xs font-medium text-red-600">
                {errorMsg}
              </p>
            )}

            
            {items.length === 0 ? (
              <button
              type="button"
              disabled
              className="mt-3 w-full cursor-pointer rounded-xl bg-gray-300 px-4 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800"
            >
              Your bag is empty →
            </button>
            ) : <button
              type="button"
              onClick={handleProceedToCheckout}
              className="mt-3 w-full cursor-pointer rounded-xl bg-neutral-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800"
            >
              Proceed to Checkout →
            </button> }
          </div>
        </>
      
    </aside>
  );
}