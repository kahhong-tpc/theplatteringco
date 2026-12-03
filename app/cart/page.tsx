// app/cart/page.tsx
import type { Metadata } from "next";
import CartClient from "@/components/cart/CartClient";

export const metadata: Metadata = {
  title: "Your Bag | The Plattering Co.",
  description: "Review your selected delivery items before checkout.",
};

export default function CartPage() {
  return (
    <main className="mx-auto max-w-site px-gutter pb-20 pt-28">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
          Your Bag
        </h1>
      </div>

      <CartClient />
    </main>
  );
}