// types/checkout.ts
export type CheckoutFlowType = "catering" | "delivery";

export interface CheckoutLineItem {
  id: string;
  title: string;
  subtitle?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface UnifiedCheckoutDraft {
  flowType: CheckoutFlowType;
  referenceId: string; // e.g., cartId or generated draft UUID
  memberId?: string;
  returnPath?: string;

  // Customer & Billing
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  billingAddress: string;
  billingContactName?: string;
  billingContactEmail?: string;
  billingContactPhone?: string;
  preferredPaymentMethod: "card" | "paynow";

  // Display Items & Breakdown
  items: CheckoutLineItem[];
  subtotal: number;
  surcharges: { label: string; amount: number }[];
  deliveryFee: number;
  serviceCharge: number;
  gstAmount: number;
  discountAmount: number;
  promoCode?: string;
  grandTotal: number;
  

  // Raw metadata passed straight through to /api/orders on confirmation
  rawOrderPayload: Record<string, any>;
}