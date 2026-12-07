// components/delivery-summary/DeliveryDetailClient.tsx
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useDeliveryCart } from "@/context/DeliveryCartContext";
import type { DeliveryProduct } from "@/lib/wixStores";

export default function DeliveryDetailClient({
  product,
}: {
  product: DeliveryProduct;
}) {
  const { items, addItem } = useDeliveryCart();

  // Option selection (defaults to first option if options exist)
  const hasOptions = Boolean(product.options && product.options.length > 0);
  const [selectedOptionId, setSelectedOptionId] = useState<string>(
    product.options?.[0]?.id || ""
  );

  const activeOption = useMemo(
    () =>
      hasOptions
        ? product.options!.find((o) => o.id === selectedOptionId) ||
          product.options![0]
        : null,
    [hasOptions, product.options, selectedOptionId]
  );

  const galleryImages = useMemo(() => {
    const list: string[] =
      activeOption?.images && activeOption.images.length > 0
        ? activeOption.images
        : product.images && product.images.length > 0
        ? product.images
        : product.imageUrl
        ? [product.imageUrl]
        : [];
    return list.filter(Boolean).slice(0, 5);
  }, [activeOption, product.images, product.imageUrl]);

  const activePrice = activeOption ? activeOption.price : product.price;
  const activeFormattedPrice = activeOption
    ? activeOption.formattedPrice
    : product.formattedPrice;
  const activeInStock = activeOption
  ? activeOption.inStock ?? product.inStock ?? true
  : product.inStock ?? true;

  const minOrderQty = Math.max(1, product.minOrderQty || 1);
  const qtyStep = Math.max(1, product.qtyStep || 1);

  // Count how many of this product (or selected option) are already in the bag
  const inBagQty = useMemo(() => {
    const targetId = activeOption
      ? `${product.id}__${activeOption.id}`
      : product.id;
    return items
      .filter((i) => i.productId === targetId)
      .reduce((sum, i) => sum + i.quantity, 0);
  }, [items, product.id, activeOption]);

  // Require full minOrderQty only if not yet in the bag; otherwise allow adding in `qtyStep` increments
  const effectiveMinAdd = inBagQty >= minOrderQty ? qtyStep : minOrderQty;

  const [quantity, setQuantity] = useState<number>(effectiveMinAdd);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const snapQuantity = (raw: number) => {
    const safe = Math.max(
      effectiveMinAdd,
      Math.floor(Number(raw) || effectiveMinAdd)
    );
    if (qtyStep <= 1) return safe;
    return (
      effectiveMinAdd +
      Math.ceil((safe - effectiveMinAdd) / qtyStep) * qtyStep
    );
  };

    function handleAddToBag() {
      if (!activeInStock || quantity < effectiveMinAdd) return;

      const displayName = activeOption
        ? `${product.name} (${activeOption.label})`
        : product.name;

      addItem(
        {
          productId: activeOption
            ? `${product.id}__${activeOption.id}`
            : product.id,
          optionLabel: activeOption?.label,
          choices: activeOption?.choices,
          name: displayName,
          price: activePrice,
          formattedPrice: activeFormattedPrice,
          imageUrl: galleryImages[0],
          slug: product.slug,
          sku: product.sku ?? undefined,
          minOrderQty,
          qtyStep,
        },
        quantity
      );

      // Reset stepper to 1 interval step for subsequent top-ups
      setQuantity(qtyStep);
      setAddedFeedback(true);
      setTimeout(() => setAddedFeedback(false), 1400);
    }

  return (
    <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
      {/* Left Main Column: 5-Image Grid (1-2 / 3-4 / 5 centered) */}
        <div className="lg:col-span-7">
        {galleryImages.length === 0 ? (
            <div className="flex aspect-[4/3] w-full items-center justify-center rounded-2xl border border-gray-200 bg-gray-100 text-sm text-gray-400">
            No Image Available
            </div>
        ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {galleryImages.map((imgUrl, idx) => {
                // When there are 5 images (or an odd final image), center the last one across both columns
                const isLastOdd =
                galleryImages.length % 2 === 1 && idx === galleryImages.length - 1;

                return (
                <div
                    key={`${imgUrl}-${idx}`}
                    className={`relative aspect-[4/3] overflow-hidden rounded-2xl border border-gray-200 bg-gray-100 ${
                    isLastOdd ? "sm:col-span-2 sm:mx-auto sm:w-1/2" : ""
                    }`}
                >
                    <img
                    src={imgUrl}
                    alt={`${product.name} — photo ${idx + 1}`}
                    className="h-full w-full object-cover"
                    />
                </div>
                );
            })}
            </div>
        )}
        </div>

      {/* Right Column: Product Details, Selection, Quantity & Add to Bag */}
      <div className="lg:col-span-5">
        <div className="sticky top-6 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          {product.sku && (
            <p className="text-xs font-medium uppercase tracking-wider text-gray-400">
              SKU: {product.sku}
            </p>
          )}

          <h1 className="mt-1 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
            {product.name}
          </h1>

          <p className="mt-3 text-2xl font-semibold text-gray-900">
            {activeFormattedPrice}
          </p>

          {/* Description */}
          {product.description && (
            <div className="mt-5 border-t border-gray-100 pt-5 text-sm leading-relaxed text-gray-600 whitespace-pre-line">
              {product.description}
            </div>
          )}

            {/* Selection: A la carte / Set meal */}
            {hasOptions && (
            <div className="mt-6 border-t border-gray-100 pt-5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-700">
                Selection
                </label>
                <div className="mt-2.5 gap-2.5 flex flex-col">
                {product.options!.map((opt) => {
                    const selected = activeOption?.id === opt.id;
                    return (
                    <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedOptionId(opt.id)}
                        className={`cursor-pointer rounded-xl border px-3.5 py-2.5 text-left flex justify-between items-center transition ${
                        selected
                            ? "border-black bg-black text-white shadow-sm"
                            : "border-gray-300 bg-white text-gray-800 hover:border-black"
                        }`}
                    >
                        <div>
                            <span className="block text-sm font-semibold">{opt.label}</span>
                            <span className="text-sm">{opt.description}</span>
                        </div>
                        
                        <span
                        className={`mt-0.5 block text-xs ${
                            selected ? "text-gray-200" : "text-gray-500"
                        }`}
                        >
                        {opt.formattedPrice}
                        </span>
                    </button>
                    );
                })}
                </div>
            </div>
            )}

          {/* Quantity & Add to Bag */}
          <div className="mt-6 border-t border-gray-100 pt-6">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-700">
                Quantity
              </label>
              {(minOrderQty > 1 || qtyStep > 1) && (
                <span className="text-xs font-medium text-amber-700">
                  {minOrderQty > 1 ? `Min. ${minOrderQty}` : ""}
                  {minOrderQty > 1 && qtyStep > 1 ? " • " : ""}
                  {qtyStep > 1 ? `Increments of ${qtyStep}` : ""}
                </span>
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-3">
              {/* Quantity Stepper */}
              <div className="inline-flex items-center rounded-xl border border-gray-300 bg-gray-50">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= effectiveMinAdd}
                  onClick={() =>
                    setQuantity((q) => Math.max(effectiveMinAdd, q - qtyStep))
                  }
                  className="flex h-11 w-11 cursor-pointer items-center justify-center text-base font-bold text-gray-800 hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  −
                </button>
                <input
                  type="number"
                  min={effectiveMinAdd}
                  step={qtyStep}
                  aria-label="Quantity"
                  value={quantity}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    if (!Number.isNaN(parsed) && parsed >= 1) {
                      setQuantity(parsed);
                    }
                  }}
                  onBlur={() => setQuantity((q) => snapQuantity(q))}
                  className="h-11 w-12 border-x border-gray-300 bg-white text-center text-sm font-bold text-gray-900 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => q + qtyStep)}
                  className="flex h-11 w-11 cursor-pointer items-center justify-center text-base font-bold text-gray-800 hover:bg-gray-200"
                >
                  +
                </button>
              </div>

              {/* Add to Bag Button */}
              <button
                type="button"
                disabled={!activeInStock}
                onClick={handleAddToBag}
                className="h-11 flex-1 cursor-pointer rounded-xl bg-black px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-300"
              >
                {!activeInStock
                  ? "Out of Stock"
                  : addedFeedback
                  ? "Added to Bag ✓"
                  : `Add to Bag — S$${(activePrice * quantity).toFixed(2)}`}
              </button>
            </div>

            {inBagQty > 0 && (
              <div className="mt-3 flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
                <span>
                  Currently <strong>{inBagQty}</strong> in your bag
                </span>
                <Link
                  href="/delivery"
                  className="font-semibold text-black underline hover:opacity-75"
                >
                  Back to Menu →
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}