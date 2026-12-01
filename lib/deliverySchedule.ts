// lib/deliverySchedule.ts
export interface DeliverySchedule {
  deliveryDate: string;
  deliveryTime: string;
}

const STORAGE_KEY = "wix_delivery_schedule";
export const DELIVERY_SCHEDULE_UPDATED_EVENT = "wix-delivery-schedule-updated";

export function getSavedDeliverySchedule(): DeliverySchedule {
  if (typeof window === "undefined") {
    return { deliveryDate: "", deliveryTime: "12:00" };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { deliveryDate: "", deliveryTime: "12:00" };
    const parsed = JSON.parse(raw);
    return {
      deliveryDate: String(parsed?.deliveryDate || ""),
      deliveryTime: String(parsed?.deliveryTime || "12:00"),
    };
  } catch {
    return { deliveryDate: "", deliveryTime: "12:00" };
  }
}

export function saveDeliverySchedule(next: DeliverySchedule) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(DELIVERY_SCHEDULE_UPDATED_EVENT));
}