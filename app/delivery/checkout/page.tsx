// app/delivery/checkout/page.tsx
import type { Metadata } from "next";
import CheckoutClient from "@/components/delivery-summary/CheckoutClient";

export const metadata: Metadata = {
  title: "Checkout | The Plattering Co.",
  description: "Complete your delivery schedule and address details.",
};

export default function CheckoutPage() {
  return (
    <main className="mx-auto max-w-site px-gutter pb-20 pt-28">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
          Checkout
        </h1>
      </div>

      <CheckoutClient />
    </main>
  );
}