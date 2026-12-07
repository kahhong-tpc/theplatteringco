// lib/deliveryCartRules.ts
export function getNormalizedRules(minOrderQty?: number, qtyStep?: number) {
  const minQty =
    Number.isFinite(Number(minOrderQty)) && Number(minOrderQty) > 1
      ? Math.floor(Number(minOrderQty))
      : 1;

  const step =
    Number.isFinite(Number(qtyStep)) && Number(qtyStep) > 1
      ? Math.floor(Number(qtyStep))
      : 1;

  return { minQty, step };
}

/**
 * Ensures quantity is at least `minQty` and aligned to `minQty + k * step`.
 * Example: minQty = 10, step = 5 -> valid values are 10, 15, 20, 25...
 */
export function snapToValidQuantity(
  rawQty: number,
  minOrderQty?: number,
  qtyStep?: number
): number {
  const { minQty, step } = getNormalizedRules(minOrderQty, qtyStep);
  const safeRaw = Math.max(minQty, Math.floor(Number(rawQty) || minQty));

  if (step === 1) return safeRaw;

  const offset = safeRaw - minQty;
  const stepsAboveMin = Math.ceil(offset / step);
  return minQty + stepsAboveMin * step;
}

export function isValidQuantity(
  qty: number,
  minOrderQty?: number,
  qtyStep?: number
): boolean {
  const { minQty, step } = getNormalizedRules(minOrderQty, qtyStep);
  if (qty < minQty) return false;
  return (qty - minQty) % step === 0;
}