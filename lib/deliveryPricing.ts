// lib/deliveryPricing.ts
export const BASE_DELIVERY_FEE = 50;
export const FREE_DELIVERY_THRESHOLD = 380;
export const SERVICE_CHARGE_RATE = 0.1; // Set to 0 if delivery has no service charge
export const GST_RATE = 0.09;

export function calculateDeliveryPricing(
  subtotal: number,
  locationSurchargeAmount = 0,
  isSelfPickup = false
) {
  const cleanSubtotal = Number(subtotal.toFixed(2));
  const isEmpty = cleanSubtotal <= 0;

  const isFreeStandardDelivery =
    isEmpty || subtotal >= FREE_DELIVERY_THRESHOLD;
  const standardDeliveryFee = isFreeStandardDelivery ? 0 : BASE_DELIVERY_FEE;
  const totalDeliveryFee = isEmpty
    ? 0
    : standardDeliveryFee + locationSurchargeAmount;
  const amountToFreeDelivery = Math.max(
    0,
    Number((FREE_DELIVERY_THRESHOLD - subtotal).toFixed(2))
  );
  const serviceCharge = Number((subtotal * SERVICE_CHARGE_RATE).toFixed(2));
  const gstAmount = Number(
    ((subtotal + totalDeliveryFee + serviceCharge) * GST_RATE).toFixed(2)
  );
  const grandTotal = Number(
    (subtotal + totalDeliveryFee + serviceCharge + gstAmount).toFixed(2)
  );

  if (isSelfPickup) {
    const serviceCharge = isEmpty ? 0 : Number((cleanSubtotal * 0.1).toFixed(2));
    const taxableBase = Number((cleanSubtotal + serviceCharge).toFixed(2));
    const gstAmount = isEmpty ? 0 : Number((taxableBase * 0.09).toFixed(2));
    const grandTotal = Number((taxableBase + gstAmount).toFixed(2));
    
    return {
      isEmpty,
      isFreeStandardDelivery: false,
      amountToFreeDelivery: 0,
      standardDeliveryFee: 0,
      totalDeliveryFee: 0,
      serviceCharge,
      gstAmount,
      grandTotal,
    };
  }

  return {
    isEmpty,
    isFreeStandardDelivery,
    standardDeliveryFee,
    totalDeliveryFee,
    amountToFreeDelivery,
    serviceCharge,
    gstAmount,
    grandTotal,
  };
}