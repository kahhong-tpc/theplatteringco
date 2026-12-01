// app/delivery/page.tsx
import { getDeliveryCatalogData } from "@/lib/wixStores";
import DeliveryCatalogClient from "@/components/delivery-summary/DeliveryCatalogClient";

const CATEGORY_ROW_ORDER = [
  "Festive Season",
  "Meat Platter",
];

export default async function DeliveryPage() {
  const { sections, blackoutDates } = await getDeliveryCatalogData(
    CATEGORY_ROW_ORDER
  );

  return (
    <main className="mx-auto mt-12 max-w-site px-4 py-12 sm:px-6 lg:px-8">
      <header className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">
          Delivery Menu
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          Select your delivery date first to see available platters and festive selections.
        </p>
      </header>

      <DeliveryCatalogClient
        sections={sections}
        blackoutDates={blackoutDates}
      />
    </main>
  );
}