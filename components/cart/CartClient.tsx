// components/cart/CartClient.tsx
"use client";

import Link from "next/link";
import { useDeliveryCart } from "@/context/DeliveryCartContext";

export default function CartClient() {
  const { items, updateQuantity, removeItem, clearCart } = useDeliveryCart();

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center shadow-sm">
        <h2 className="text-xl font-semibold text-gray-900">
          Your bag is empty
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">
          Browse our delivery menu to add a la carte dishes or complete set
          meals.
        </p>
        <Link
          href="/delivery"
          className="mt-6 inline-flex items-center justify-center rounded-xl bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800"
        >
          Browse Delivery Menu
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
      {/* Left Column: Line Items */}
      <div className="space-y-4 lg:col-span-7">
        <div className="flex items-center justify-between border-b border-gray-200 pb-3">
          <p className="text-sm font-medium text-gray-600">
            {totalItems} {totalItems === 1 ? "item" : "items"} in your bag
          </p>
          <button
            type="button"
            onClick={clearCart}
            className="cursor-pointer text-xs font-medium text-gray-500 underline hover:text-black"
          >
            Clear bag
          </button>
        </div>

        <ul className="divide-y divide-gray-200 rounded-2xl border border-gray-200 bg-white px-5 shadow-sm">
          {items.map((item) => {
            const lineTotal = item.price * item.quantity;

            return (
              <li
                key={item.productId}
                className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-4">
                  {/* Product Thumbnail */}
                  <Link
                    href={item.slug ? `/delivery/${item.slug}` : "/delivery"}
                    className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-gray-200 bg-gray-100"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[11px] text-gray-400">
                        No Image
                      </div>
                    )}
                  </Link>

                  {/* Title, Variant & Unit Price */}
                  <div>
                    <Link
                      href={item.slug ? `/delivery/${item.slug}` : "/delivery"}
                      className="text-base font-semibold text-gray-900 hover:underline"
                    >
                      {item.name}
                    </Link>

                    {item.optionLabel && (
                      <span className="mt-1 inline-block rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                        {item.optionLabel}
                      </span>
                    )}

                    <p className="mt-1.5 text-sm text-gray-500">
                      {item.formattedPrice || `S$${item.price.toFixed(2)}`} each
                    </p>
                  </div>
                </div>

                {/* Quantity Stepper, Line Total & Remove */}
                <div className="flex items-center justify-between gap-5 sm:justify-end">
                  <div className="inline-flex items-center rounded-xl border border-gray-300 bg-gray-50">
                    <button
                      type="button"
                      aria-label={`Decrease quantity of ${item.name}`}
                      onClick={() =>
                        item.quantity <= 1
                          ? removeItem(item.productId)
                          : updateQuantity(item.productId, item.quantity - 1)
                      }
                      className="flex h-9 w-9 cursor-pointer items-center justify-center text-sm font-bold text-gray-800 hover:bg-gray-200"
                    >
                      −
                    </button>
                    <span className="w-9 text-center text-sm font-semibold text-gray-900">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase quantity of ${item.name}`}
                      onClick={() =>
                        updateQuantity(item.productId, item.quantity + 1)
                      }
                      className="flex h-9 w-9 cursor-pointer items-center justify-center text-sm font-bold text-gray-800 hover:bg-gray-200"
                    >
                      +
                    </button>
                  </div>

                  <div className="w-20 text-right">
                    <p className="text-sm font-semibold text-gray-900">
                      S${lineTotal.toFixed(2)}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeItem(item.productId)}
                      className="mt-1 cursor-pointer text-xs text-gray-400 hover:text-red-600"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="pt-2">
          <Link
            href="/delivery"
            className="text-sm font-semibold text-gray-800 underline hover:text-black"
          >
            ← Continue Shopping
          </Link>
        </div>
      </div>

      {/* Right Column: Order Summary */}
      <div className="lg:col-span-5">
        <div className="sticky top-24 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-bold text-gray-900">Order Summary</h2>

          <dl className="mt-5 space-y-3 border-t border-gray-100 pt-5 text-sm">
            <div className="flex justify-between text-gray-600">
              <dt>Subtotal ({totalItems} items)</dt>
              <dd className="font-medium text-gray-900">
                S${subtotal.toFixed(2)}
              </dd>
            </div>
            <div className="flex justify-between text-gray-600">
              <dt>Delivery Fee</dt>
              <dd className="text-gray-500">Calculated at checkout</dd>
            </div>
            <div className="flex justify-between border-t border-gray-200 pt-4 text-base font-bold text-gray-900">
              <dt>Estimated Total</dt>
              <dd>S${subtotal.toFixed(2)}</dd>
            </div>
          </dl>

          <Link
            href="/delivery/checkout"
            className="mt-6 flex h-12 w-full items-center justify-center rounded-xl bg-black px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-neutral-800"
          >
            Proceed to Checkout
          </Link>
        </div>
      </div>
    </div>
  );
}