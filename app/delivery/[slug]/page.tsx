// app/delivery/[slug]/page.tsx
import { notFound } from "next/navigation";
import Link from "next/link";
import { getDeliveryProductBySlug } from "@/lib/wixStores";
import DeliveryDetailClient from "@/components/delivery-summary/DeliveryDetailClient";

export default async function DeliveryDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getDeliveryProductBySlug(slug);

  if (!product) {
    notFound();
  }

  return (
    <main className="mx-auto mt-12 max-w-site px-4 py-10 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-6 text-xs text-gray-500">
        <ol className="flex items-center gap-2">
          <li>
            <Link href="/delivery" className="hover:text-gray-900 hover:underline">
              Delivery Menu
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li className="truncate font-medium text-gray-900">{product.name}</li>
        </ol>
      </nav>

      <DeliveryDetailClient product={product} />
    </main>
  );
}