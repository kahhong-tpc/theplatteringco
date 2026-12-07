// components/delivery-summary/AddToCartButton.tsx
"use client";

import { useState } from "react";
import { useDeliveryCart } from "@/context/DeliveryCartContext";

interface AddToCartButtonProps {
  productId: string;
  name: string;
  price: number;
  formattedPrice: string;
  imageUrl?: string;
  slug?: string;
  sku?: string;
  quantity?: number;
  minOrderQty?: number;
  qtyStep?: number;
  inStock?: boolean;
  label?: string;
  className?: string;
  optionLabel?: string; // e.g., "A la carte" | "Set meal"
  choices?: Record<string, string>; // e.g., { "Meal Option": "Set meal" }
}

export default function AddToCartButton({
  productId,
  name,
  price,
  formattedPrice,
  imageUrl,
  slug,
  sku,
  quantity,
  minOrderQty = 1,
  qtyStep = 1,
  inStock = true,
  label,
  className = "",
  optionLabel,
  choices,
}: AddToCartButtonProps) {
  const { items, addItem } = useDeliveryCart();
  const [added, setAdded] = useState(false);

  const safeMinQty = Math.max(1, Math.floor(Number(minOrderQty) || 1));
  const safeStep = Math.max(1, Math.floor(Number(qtyStep) || 1));

  const alreadyInBag = items.some((i) => i.productId === productId);

  function handleAdd(e: React.MouseEvent<HTMLButtonElement>) {
    // Prevent parent <Link> navigation when used inside a product card
    e.preventDefault();
    e.stopPropagation();

    if (!inStock) return;

    // If caller passed explicit quantity, use it; otherwise add `safeMinQty` on first add or `safeStep` if already in cart
    const qtyToAdd =
      quantity !== undefined
        ? quantity
        : alreadyInBag
        ? safeStep
        : safeMinQty;

    addItem(
      {
        productId,
        name,
        price,
        formattedPrice,
        imageUrl,
        slug,
        sku,
        optionLabel,
        choices,
        minOrderQty: safeMinQty,
        qtyStep: safeStep,
      },
      qtyToAdd
    );

    setAdded(true);
    setTimeout(() => setAdded(false), 1200);
  }

  const resolvedLabel =
    label ||
    (safeMinQty > 1 && !alreadyInBag
      ? `Add ${safeMinQty} to Cart`
      : safeStep > 1 && alreadyInBag
      ? `Add +${safeStep} More`
      : "Add to Cart");

  return (
    <button
      type="button"
      disabled={!inStock}
      onClick={handleAdd}
      className={
        className ||
        "w-full rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-400"
      }
    >
      {!inStock ? "Out of Stock" : added ? "Added ✓" : resolvedLabel}
    </button>
  );
}