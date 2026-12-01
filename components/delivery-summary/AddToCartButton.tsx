// components/delivery-summary/AddToCartButton.tsx
"use client";

import { useState } from "react";
import { createClient, OAuthStrategy } from "@wix/sdk";
import { currentCart } from "@wix/ecom";

const WIX_STORES_APP_ID = "215238eb-22a5-4c36-9e7b-e7c08025e04e";

function getWixBrowserClient() {
  const client = createClient({
    modules: { currentCart },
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

interface AddToCartButtonProps {
  productId: string;
  quantity?: number;
  variantId?: string;
  inStock?: boolean;
  label?: string;
  className?: string;
}

export default function AddToCartButton({
  productId,
  quantity = 1,
  variantId,
  inStock = true,
  label = "Add to Cart",
  className = "",
}: AddToCartButtonProps) {
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  async function handleAdd(e: React.MouseEvent<HTMLButtonElement>) {
    // Prevent parent <Link> navigation when used inside a product card
    e.preventDefault();
    e.stopPropagation();

    if (!inStock || adding) return;
    setAdding(true);

    try {
      const wix = getWixBrowserClient();

      await wix.currentCart.addToCurrentCart({
        lineItems: [
          {
            catalogReference: {
              appId: WIX_STORES_APP_ID,
              catalogItemId: productId,
              ...(variantId ? { options: { variantId } } : {}),
            },
            quantity,
          },
        ],
      });

      localStorage.setItem(
        "wix_visitor_tokens",
        JSON.stringify(wix.auth.getTokens())
      );

      // Notify DeliveryOrderSummary on the same page to refresh
      window.dispatchEvent(new Event("wix-cart-updated"));

      setAdded(true);
      setTimeout(() => setAdded(false), 1500);
    } catch (err) {
      console.error("Failed to add item to cart:", err);
    } finally {
      setAdding(false);
    }
  }

  return (
    <button
      type="button"
      disabled={!inStock || adding}
      onClick={handleAdd}
      className={
        className ||
        "w-full rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-400"
      }
    >
      {!inStock
        ? "Out of Stock"
        : adding
        ? "Adding..."
        : added
        ? "Added ✓"
        : label}
    </button>
  );
}