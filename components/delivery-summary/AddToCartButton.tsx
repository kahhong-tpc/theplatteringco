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
  quantity = 1,
  inStock = true,
  label = "Add to Cart",
  className = "",
  optionLabel,
  choices,
}: AddToCartButtonProps) {
  const { addItem } = useDeliveryCart();
  const [added, setAdded] = useState(false);

  function handleAdd(e: React.MouseEvent<HTMLButtonElement>) {
    // Prevent parent <Link> navigation when used inside a product card
    e.preventDefault();
    e.stopPropagation();

    if (!inStock) return;

    addItem(
      {
        productId,
        name,
        price,
        formattedPrice,
        imageUrl,
        slug,
        sku,
      },
      quantity
    );

    setAdded(true);
    setTimeout(() => setAdded(false), 1200);
  }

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
      {!inStock ? "Out of Stock" : added ? "Added ✓" : label}
    </button>
  );
}