// app/delivery/layout.tsx
import { DeliveryCartProvider } from "@/context/DeliveryCartContext";

export default function DeliveryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DeliveryCartProvider>{children}</DeliveryCartProvider>;
}