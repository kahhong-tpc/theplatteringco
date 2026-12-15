// components/layout/CartDrawer.tsx
"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useDeliveryCart } from "@/context/DeliveryCartContext";

interface CartDrawerProps {
  closing: boolean;
  onClose: () => void;
}

export default function CartDrawer({ closing, onClose }: CartDrawerProps) {
  const {
    items,
    totalQuantity,
    subtotal,
    quantityViolations,
    stepUpQuantity,
    stepDownQuantity,
    removeItem,
  } = useDeliveryCart();

  const isEmpty = items.length === 0;
  const hasViolations = quantityViolations.length > 0;
  const checkoutDisabled = isEmpty || hasViolations;

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  return (
    <>
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] transition-opacity duration-[340ms] ${
          closing ? "opacity-0" : "opacity-100"
        }`}
      />

      {/* Right Slide-Over Drawer */}
      <aside
        id="cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Shopping Bag"
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-[420px] flex-col bg-white text-ink shadow-xl transition-transform duration-[340ms] ease-out ${
          closing ? "translate-x-full" : "translate-x-0"
        }`}
      >
        {/* Header */}
        <div className="flex h-[72px] shrink-0 items-center justify-between border-b border-line px-6">
          <div className="flex items-center gap-2">
            <h2 className="text-[13px] font-medium uppercase tracking-[0.14em]">
              Your Bag
            </h2>
            <span className="text-[12px] text-ink-soft">({totalQuantity})</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bag"
            className="cursor-pointer border-0 bg-transparent p-2 text-[13px] tracking-[0.04em] text-ink-soft transition-colors hover:text-ink"
          >
            Close ✕
          </button>
        </div>

        {/* Scrollable Item Listing */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {isEmpty ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-[14px] text-ink-soft">Your bag is currently empty.</p>
              <Link
                href="/delivery"
                onClick={onClose}
                className="mt-4 border-b border-ink pb-0.5 text-[12px] uppercase tracking-[0.12em] text-ink"
              >
                Browse Delivery Menu
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {items.map((item) => {
                const minQty = item.minOrderQty ?? 1;
                const atMin = item.quantity <= minQty;

                return (
                  <li key={item.productId} className="flex gap-4 py-4 first:pt-0">
                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-16 w-16 shrink-0 rounded bg-neutral-100 object-cover"
                      />
                    )}

                    <div className="flex flex-1 flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[13px] font-medium leading-snug text-ink">
                            {item.name}
                          </p>
                          {item.optionLabel && (
                            <p className="mt-0.5 text-[11px] text-ink-soft">
                              {item.optionLabel}
                            </p>
                          )}
                          {minQty > 1 && (
                            <p className="mt-0.5 text-[11px] text-ink-soft">
                              Min. {minQty} pax
                              {item.qtyStep && item.qtyStep > 1
                                ? ` · Increments of ${item.qtyStep}`
                                : ""}
                            </p>
                          )}
                        </div>
                        <p className="text-[13px] font-normal text-ink">
                          ${(item.price * item.quantity).toFixed(2)}
                        </p>
                      </div>

                      {/* Step-aware Quantity Controls & Remove */}
                      <div className="mt-3 flex items-center justify-between">
                        <div className="inline-flex items-center border border-line">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            disabled={atMin}
                            onClick={() => stepDownQuantity(item.productId)}
                            className={`h-7 w-7 bg-transparent text-[13px] ${
                              atMin
                                ? "cursor-not-allowed text-neutral-300"
                                : "cursor-pointer text-ink hover:bg-neutral-50"
                            }`}
                          >
                            −
                          </button>
                          <span className="min-w-[32px] text-center text-[12px]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => stepUpQuantity(item.productId)}
                            className="h-7 w-7 cursor-pointer bg-transparent text-[13px] text-ink hover:bg-neutral-50"
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(item.productId)}
                          className="cursor-pointer border-0 bg-transparent text-[11px] text-ink-soft underline-offset-2 hover:text-ink hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 border-t border-line bg-white px-6 py-5">
          <div className="mb-4 flex items-center justify-between text-[13px]">
            <span className="uppercase tracking-[0.1em] text-ink-soft">Subtotal</span>
            <span className="text-[15px] font-medium text-ink">
              ${subtotal.toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/cart"
              onClick={onClose}
              className="flex h-11 items-center justify-center border border-ink bg-white text-[12px] font-medium uppercase tracking-[0.12em] text-ink transition-colors hover:bg-neutral-100"
            >
              View Cart
            </Link>

            {checkoutDisabled ? (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="flex h-11 cursor-not-allowed items-center justify-center border border-line bg-neutral-100 text-[12px] font-medium uppercase tracking-[0.12em] text-neutral-400"
              >
                Checkout
              </button>
            ) : (
              <Link
                href="/delivery/checkout"
                onClick={onClose}
                className="flex h-11 items-center justify-center border border-ink bg-ink text-[12px] font-medium uppercase tracking-[0.12em] text-white transition-opacity hover:opacity-90"
              >
                Checkout
              </Link>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}