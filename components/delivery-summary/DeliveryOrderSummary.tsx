// components/delivery-summary/DeliveryOrderSummary.tsx
"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient, OAuthStrategy } from "@wix/sdk";
import { currentCart } from "@wix/ecom";
import { redirects } from "@wix/redirects";
import {
  getSavedDeliverySchedule,
  saveDeliverySchedule,
  DELIVERY_SCHEDULE_UPDATED_EVENT,
} from "@/lib/deliverySchedule";

function getWixBrowserClient() {
  const client = createClient({
    modules: { currentCart, redirects },
    auth: OAuthStrategy({
      clientId: process.env.NEXT_PUBLIC_WIX_CLIENT_ID!,
    }),
  });

  if (typeof window !== "undefined") {
    const savedTokens = localStorage.getItem("wix_visitor_tokens");
    if (savedTokens) {
      try {
        client.auth.setTokens(JSON.parse(savedTokens));
      } catch {
        localStorage.removeItem("wix_visitor_tokens");
      }
    }
  }

  return client;
}

export default function DeliveryOrderSummary() {
  const [cart, setCart] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

  const [errorMsg, setErrorMsg] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [deliveryTime, setDeliveryTime] = useState("12:00");
  const [deliveryAddress, setDeliveryAddress] = useState("");

  const syncSchedule = useCallback(() => {
    const saved = getSavedDeliverySchedule();
    setDeliveryDate(saved.deliveryDate);
    setDeliveryTime(saved.deliveryTime || "12:00");
  }, []);

  const fetchCart = useCallback(async () => {
    try {
      const wix = getWixBrowserClient();
      const activeCart = await wix.currentCart.getCurrentCart();
      setCart(activeCart);
      localStorage.setItem(
        "wix_visitor_tokens",
        JSON.stringify(wix.auth.getTokens())
      );
    } catch (err: any) {
      if (err?.details?.applicationError?.code === "OWNED_CART_NOT_FOUND") {
        setCart(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCart();
    syncSchedule();

    window.addEventListener("wix-cart-updated", fetchCart);
    window.addEventListener(DELIVERY_SCHEDULE_UPDATED_EVENT, syncSchedule);
    return () => {
      window.removeEventListener("wix-cart-updated", fetchCart);
      window.removeEventListener(DELIVERY_SCHEDULE_UPDATED_EVENT, syncSchedule);
    };
  }, [fetchCart, syncSchedule]);

  async function handleQuantityChange(lineItemId: string, nextQty: number) {
    setUpdatingId(lineItemId);
    setErrorMsg("");
    try {
      const wix = getWixBrowserClient();
      if (nextQty <= 0) {
        const { cart: updated } =
          await wix.currentCart.removeLineItemsFromCurrentCart([lineItemId]);
        setCart(updated);
      } else {
        const { cart: updated } =
          await wix.currentCart.updateCurrentCartLineItemQuantity([
            { _id: lineItemId, quantity: nextQty },
          ]);
        setCart(updated);
      }
    } catch {
      setErrorMsg("Could not update item quantity. Please try again.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleProceedToCheckout() {
    if (!deliveryDate) {
      setErrorMsg("Please select a delivery date first.");
      return;
    }
    if (!deliveryAddress.trim()) {
      setErrorMsg("Please enter your delivery address and postal code.");
      return;
    }

    setCheckingOut(true);
    setErrorMsg("");

    try {
      const wix = getWixBrowserClient();

      const note = [
        `Delivery Date: ${deliveryDate}`,
        deliveryTime ? `Delivery Time: ${deliveryTime}` : "",
        `Address: ${deliveryAddress.trim()}`,
      ]
        .filter(Boolean)
        .join(" | ");

      await wix.currentCart.updateCurrentCart({
        cartInfo: { buyerNote: note },
      });

      const { checkoutId } =
        await wix.currentCart.createCheckoutFromCurrentCart({
          channelType: currentCart.ChannelType.WEB,
        });

      const { redirectSession } =
        await wix.redirects.createRedirectSession({
          ecomCheckout: { checkoutId },
          callbacks: {
            postFlowUrl: `${window.location.origin}/delivery`,
          },
        });

      if (redirectSession?.fullUrl) {
        window.location.href = redirectSession.fullUrl;
      }
    } catch {
      setErrorMsg("Unable to start checkout. Please try again.");
      setCheckingOut(false);
    }
  }

  const lineItems = cart?.lineItems || [];
  const subtotal =
    cart?.subtotal?.formattedAmount ||
    `$${lineItems
      .reduce(
        (sum: number, item: any) =>
          sum + Number(item.price?.amount || 0) * (item.quantity || 1),
        0
      )
      .toFixed(2)}`;

  return (
    <aside className="sticky top-6 rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
        <h2 className="text-lg font-semibold text-neutral-900">
          Order Summary
        </h2>
        <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
          {lineItems.reduce((acc: number, i: any) => acc + (i.quantity || 0), 0)}{" "}
          items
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

      {loading ? (
        <p className="py-8 text-center text-sm text-neutral-500">
          Loading cart...
        </p>
      ) : lineItems.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm text-neutral-600">Your delivery cart is empty.</p>
          <p className="mt-1 text-xs text-neutral-400">
            Hover over any item on the left to quick-add or view details.
          </p>
        </div>
      ) : (
        <>
          <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto py-2">
            {lineItems.map((item: any) => {
              const name = item.productName?.original || "Item";
              const unitPrice = Number(item.price?.amount || 0);
              const qty = item.quantity || 1;
              const isBusy = updatingId === item._id;

              return (
                <li
                  key={item._id}
                  className="flex items-start justify-between gap-3 py-3 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-neutral-900">
                      {name}
                    </p>
                    <p className="text-xs text-neutral-500">
                      ${unitPrice.toFixed(2)} each
                    </p>

                    <div className="mt-2 inline-flex items-center rounded-lg border border-neutral-200">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQuantityChange(item._id, qty - 1)}
                        className="px-2 py-0.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40"
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>
                      <span className="px-2.5 text-xs font-medium text-neutral-900">
                        {qty}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQuantityChange(item._id, qty + 1)}
                        className="px-2 py-0.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <p className="font-semibold text-neutral-900">
                    ${(unitPrice * qty).toFixed(2)}
                  </p>
                </li>
              );
            })}
          </ul>

          <div className="space-y-3 border-t border-neutral-200 pt-4">
            {/* Fallback date input if customer landed directly on /delivery/[slug] */}
            {!deliveryDate && (
              <div>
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

            <div>
              <label className="block text-xs font-medium text-neutral-700">
                Delivery Address & Postal Code
              </label>
              <textarea
                rows={2}
                placeholder="e.g. 1 Raffles Place, #10-01, Singapore 048616"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4 border-t border-neutral-200 pt-4">
            <div className="flex items-center justify-between text-base font-semibold text-neutral-900">
              <span>Subtotal</span>
              <span>{subtotal}</span>
            </div>

            {errorMsg && (
              <p className="mt-2 text-xs font-medium text-red-600">
                {errorMsg}
              </p>
            )}

            <button
              type="button"
              disabled={checkingOut}
              onClick={handleProceedToCheckout}
              className="mt-4 w-full rounded-xl bg-neutral-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
            >
              {checkingOut ? "Redirecting to Checkout..." : "Proceed to Checkout"}
            </button>
          </div>
        </>
      )}
    </aside>
  );
}