// lib/deliveryOrderDocuments.ts
import {
  BASE_DELIVERY_FEE,
  FREE_DELIVERY_THRESHOLD,
  SERVICE_CHARGE_RATE,
  GST_RATE,
} from "./deliveryPricing";

export const COMPANY_INFO = {
  name: "YOUR COMPANY NAME PTE. LTD.",
  uen: "UEN: 202600000X",
  gstRegNo: "GST Reg No: 202600000X",
  address: "123 Tampines Industrial Ave, #01-01, Singapore 528000",
  phone: "+65 6123 4567",
  email: "orders@yourdomain.com",
};

export interface DeliveryPdfItem {
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  options: string[];
}

export interface NormalizedDeliveryOrder {
  orderId: string;
  orderNumber: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  primaryPhone: string;
  secondaryPhone: string;
  deliveryAddress: string;
  billingAddress: string;
  deliveryDate: string;
  timeSlot: string;
  deliveryNotes: string;
  items: DeliveryPdfItem[];
  subtotal: number;
  discountCode: string;
  discountAmount: number;
  deliveryFee: number;
  serviceCharge: number;
  gstAmount: number;
  grandTotal: number;
}

function formatAddress(addr?: {
  addressLine1?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  country?: string;
}): string {
  if (!addr) return "-";
  return [
    addr.addressLine1,
    addr.addressLine2,
    addr.postalCode ? `Singapore ${addr.postalCode}` : undefined,
  ]
    .filter(Boolean)
    .join(", ");
}

function parseBuyerNote(buyerNote?: string | null) {
  if (!buyerNote) {
    return {
      deliveryDate: "-",
      timeSlot: "-",
      contact2: "",
      deliveryNotes: "",
    };
  }
  try {
    const parsed = JSON.parse(buyerNote);
    return {
      deliveryDate: parsed.deliveryDate || "-",
      timeSlot: parsed.timeSlot || "-",
      contact2: parsed.contact2 || "",
      deliveryNotes: parsed.deliveryNotes || "",
    };
  } catch {
    return {
      deliveryDate: "-",
      timeSlot: "-",
      contact2: "",
      deliveryNotes: buyerNote,
    };
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeWixDeliveryOrder(order: any): NormalizedDeliveryOrder {
  const hiddenFeeIds = new Set(
    [
      process.env.NEXT_PUBLIC_WIX_CUSTOM_DOLLAR_PRODUCT_ID,
      process.env.NEXT_PUBLIC_WIX_CUSTOM_ADDON_PRODUCT_ID,
    ].filter(Boolean)
  );

  const rawLineItems = order?.lineItems || [];
  const foodItems: DeliveryPdfItem[] = [];
  let rawFoodSubtotal = 0;

  for (const item of rawLineItems) {
    const catalogItemId = item?.catalogReference?.catalogItemId;
    if (catalogItemId && hiddenFeeIds.has(catalogItemId)) {
      continue; // Exclude $1.00 and $0.01 proxy items
    }

    const quantity = Number(item?.quantity || 1);
    const unitPrice = Number(item?.price?.amount || 0);
    const lineTotal = Number(
      item?.totalPriceAfterTax?.amount ??
        item?.totalPriceBeforeTax?.amount ??
        (unitPrice * quantity).toFixed(2)
    );

    const options: string[] = (item?.descriptionLines || [])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((d: any) => {
        const label = d?.name?.translated || d?.name?.original || "";
        const val =
          d?.plainText?.translated ||
          d?.plainText?.original ||
          d?.colorInfo?.translated ||
          "";
        return label && val ? `${label}: ${val}` : val || label;
      })
      .filter(Boolean);

    foodItems.push({
      name: item?.productName?.translated || item?.productName?.original || "Menu Item",
      quantity,
      unitPrice,
      lineTotal,
      options,
    });

    rawFoodSubtotal += unitPrice * quantity;
  }

  const subtotal = Number(rawFoodSubtotal.toFixed(2));
  const discountAmount = Number(order?.priceSummary?.discount?.amount || 0);
  const netFoodSubtotal = Number(Math.max(0, subtotal - discountAmount).toFixed(2));
  const wixPaidTotal = Number(order?.priceSummary?.total?.amount || 0);

  // Reconcile delivery fee (including any location surcharge) from the exact Wix order total
  const serviceCharge = Number((netFoodSubtotal * SERVICE_CHARGE_RATE).toFixed(2));
  const preGstTotal = Number((wixPaidTotal / (1 + GST_RATE)).toFixed(2));
  const derivedDeliveryFee = Number(
    Math.max(0, preGstTotal - netFoodSubtotal - serviceCharge).toFixed(2)
  );

  // Fallback if wixPaidTotal was 0 (e.g. draft test order)
  const deliveryFee =
    wixPaidTotal > 0
      ? derivedDeliveryFee
      : netFoodSubtotal >= FREE_DELIVERY_THRESHOLD
      ? 0
      : BASE_DELIVERY_FEE;

  const gstAmount =
    wixPaidTotal > 0
      ? Number((wixPaidTotal - netFoodSubtotal - deliveryFee - serviceCharge).toFixed(2))
      : Number(((netFoodSubtotal + deliveryFee + serviceCharge) * GST_RATE).toFixed(2));

  const grandTotal =
    wixPaidTotal > 0
      ? wixPaidTotal
      : Number((netFoodSubtotal + deliveryFee + serviceCharge + gstAmount).toFixed(2));

  const meta = parseBuyerNote(order?.buyerNote);
  const recipient = order?.recipientInfo?.contactDetails || order?.buyerInfo || {};
  const customerName =
    [recipient.firstName, recipient.lastName].filter(Boolean).join(" ") ||
    order?.buyerInfo?.email ||
    "Customer";

  const deliveryAddress = formatAddress(
    order?.recipientInfo?.address ||
      order?.shippingInfo?.logistics?.shippingDestination?.address
  );
  const billingAddress = formatAddress(order?.billingInfo?.address) || deliveryAddress;

  const couponCodes = (order?.appliedDiscounts || [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((d: any) => d?.coupon?.code)
    .filter(Boolean)
    .join(", ");

  return {
    orderId: order?._id || "",
    orderNumber: String(order?.number || order?._id?.slice(0, 8) || "0000"),
    createdAt: order?._createdDate
      ? new Date(order._createdDate).toLocaleDateString("en-SG", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : new Date().toLocaleDateString("en-SG"),
    customerName,
    customerEmail: order?.buyerInfo?.email || "-",
    primaryPhone: recipient.phone || "-",
    secondaryPhone: meta.contact2,
    deliveryAddress,
    billingAddress: billingAddress === "-" ? deliveryAddress : billingAddress,
    deliveryDate: meta.deliveryDate,
    timeSlot: meta.timeSlot,
    deliveryNotes: meta.deliveryNotes,
    items: foodItems,
    subtotal,
    discountCode: couponCodes,
    discountAmount,
    deliveryFee,
    serviceCharge,
    gstAmount,
    grandTotal,
  };
}