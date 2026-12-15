// app/checkout/page.tsx
"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { UnifiedCheckoutDraft } from "@/types/checkout";

function CheckoutContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const flowType = searchParams.get("type") === "delivery" ? "delivery" : "catering";

    const [draft, setDraft] = useState<UnifiedCheckoutDraft | null>(null);
    const [paymentMethod, setPaymentMethod] = useState<"card" | "paynow">("card");
    const [promoInput, setPromoInput] = useState("");
    const [appliedPromo, setAppliedPromo] = useState<{
        code: string;
        discountAmount: number;
    } | null>(null);
    const [promoError, setPromoError] = useState("");
    const [applyingPromo, setApplyingPromo] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [payError, setPayError] = useState("");

    useEffect(() => {
        const raw = sessionStorage.getItem("unified_checkout_draft");
        if (!raw) return;
        try {
            const parsed: UnifiedCheckoutDraft = JSON.parse(raw);
            setDraft(parsed);
            if (parsed.preferredPaymentMethod) {
                setPaymentMethod(parsed.preferredPaymentMethod);
            }
            if (parsed.promoCode && parsed.discountAmount > 0) {
                setAppliedPromo({
                    code: parsed.promoCode,
                    discountAmount: parsed.discountAmount,
                });
            }
        } catch {
            sessionStorage.removeItem("unified_checkout_draft");
        }
    }, []);

    useEffect(() => {
        if (!draft || appliedPromo) return;

        let cancelled = false;
        async function checkAutoPromo() {
            try {
                const res = await fetch("/api/checkout/auto-promo", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        flowType: draft!.flowType,
                        subtotal: draft!.subtotal,
                        customerEmail: draft!.customerEmail,
                    }),
                });
                const data = await res.json();
                if (!cancelled && data?.promo) {
                    setAppliedPromo({
                        code: data.promo.code,
                        discountAmount: Number(data.promo.discountAmount) || 0,
                    });
                }
            } catch {
                // Silent fail so checkout still works normally
            }
        }

        checkAutoPromo();
        return () => {
            cancelled = true;
        };
    }, [draft]);

    if (!draft) {
        return (
            <main className="mx-auto max-w-2xl px-4 py-20 text-center">
                <h1 className="text-xl font-bold text-gray-900">No Active Checkout Session</h1>
                <p className="mt-2 text-sm text-gray-600">
                    Your session may have expired. Please return to the menu to review your order.
                </p>
                <button
                    type="button"
                    onClick={() => router.push(flowType === "delivery" ? "/delivery" : "/catering")}
                    className="mt-6 rounded-lg bg-black px-6 py-2.5 text-sm font-semibold text-white"
                >
                    Back to {flowType === "delivery" ? "Delivery" : "Catering"}
                </button>
            </main>
        );
    }

    const isSelfPickup = Boolean(
        (draft.rawOrderPayload as any)?.isSelfPickup ||
        (draft as any)?.isSelfPickup ||
        draft.deliveryAddress?.trim().toLowerCase() === "self-pickup"
    );

    // 1. Live pricing recalculation in app/checkout/page.tsx
    const subtotal = Number(draft?.subtotal || 0);
    const discountAmount = appliedPromo ? Number(appliedPromo.discountAmount || 0) : 0;
    const discountedSubtotal = Math.max(0, subtotal - discountAmount);

    const surchargesTotal = Array.isArray(draft?.surcharges)
        ? draft.surcharges.reduce((sum, s) => sum + Number(s.amount || 0), 0)
        : 0;
    const baseDeliveryFee = Number(draft?.deliveryFee || 0);
    const serviceCharge = Number(draft?.serviceCharge || 0);

    const taxableBase = Number(
        (discountedSubtotal + surchargesTotal + baseDeliveryFee + serviceCharge).toFixed(2)
    );
    const recalculatedGst = Number((taxableBase * 0.09).toFixed(2));
    const finalGrandTotal = Number((taxableBase + recalculatedGst).toFixed(2));

    async function handleApplyPromo() {
        if (!promoInput.trim() || !draft) return;
        setApplyingPromo(true);
        setPromoError("");
        try {
            const res = await fetch("/api/checkout/validate-promo", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    code: promoInput.trim(),
                    flowType: draft.flowType || flowType,
                    subtotal: draft.subtotal,
                    customerEmail: draft.customerEmail,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setPromoError(data.error || "Invalid promo code.");
                return;
            }

            const validDiscount = Number(data.discountAmount) || 0;
            if (validDiscount <= 0) {
                setPromoError(data.error || "This promo code is not eligible for this order.");
                return;
            }

            setAppliedPromo({
                code: data.code,
                discountAmount: validDiscount,
            });
        } catch {
            setPromoError("Could not validate promo code.");
        } finally {
            setApplyingPromo(false);
        }
    }

    async function handleSimulatePayment(outcome: "success" | "failed") {
        if (!draft) return;
        setSubmitting(true);
        setPayError("");

        try {
            const updatedOrderPayload = {
                ...(draft.rawOrderPayload || {}),
                promoCode: appliedPromo?.code || "",
                discountAmount,
                gstAmount: recalculatedGst,
                grandTotal: finalGrandTotal,
                paymentMethod: paymentMethod === "paynow" ? "PayNow" : "Credit Card",
            };

            const res = await fetch("/api/checkout/simulate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    outcome,
                    referenceId: draft.referenceId,
                    flowType: draft.flowType,
                    amount: finalGrandTotal,
                    paymentMethod,
                    promoCode: appliedPromo?.code || "",
                    discountAmount,
                    orderPayload: updatedOrderPayload,
                }),
            });

            const data = await res.json();

            if (!res.ok || !data.success) {
                setPayError(data.error || "Payment failed. Please try again.");
                setSubmitting(false);
                return;
            }

            // Sync draft for Step 4 confirmation & /api/orders saving
            if (draft.flowType === "catering") {
                sessionStorage.setItem(
                    "catering_guest_draft",
                    JSON.stringify(updatedOrderPayload)
                );
                if (data.loyalty) {
                    sessionStorage.setItem(
                        "catering_loyalty_award",
                        JSON.stringify(data.loyalty)
                    );
                }
                sessionStorage.removeItem("unified_checkout_draft");

                const targetPath = draft.returnPath || "/catering";
                const returnUrl = new URL(targetPath, window.location.origin);
                returnUrl.searchParams.set("step", "4");
                returnUrl.searchParams.set("checkoutId", draft.referenceId);

                window.location.href = returnUrl.toString();
            } else {
                const existingDeliveryDraft = JSON.parse(
                    sessionStorage.getItem("delivery_checkout_draft") || "{}"
                );
                sessionStorage.setItem(
                    "delivery_checkout_draft",
                    JSON.stringify({
                        ...existingDeliveryDraft,
                        promoCode: appliedPromo?.code || "",
                        discountAmount,
                        grandTotal: finalGrandTotal,
                        paymentMethod,
                    })
                );
                if (data.loyalty) {
                    sessionStorage.setItem(
                        "delivery_loyalty_award",
                        JSON.stringify(data.loyalty)
                    );
                }
                sessionStorage.removeItem("unified_checkout_draft");

                const targetPath = draft.returnPath || "/delivery/checkout";
                const returnUrl = new URL(targetPath, window.location.origin);
                returnUrl.searchParams.set("step", "4");
                returnUrl.searchParams.set("checkoutId", draft.referenceId);
                returnUrl.searchParams.set("total", finalGrandTotal.toFixed(2));

                window.location.href = returnUrl.toString();
            }
        } catch (err: any) {
            setPayError(err?.message || "Unexpected error during payment test.");
            setSubmitting(false);
        }
    }

    return (
        <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
            <div className="mb-6 flex items-center justify-between border-b border-gray-200 pb-4">
                <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        {draft.flowType === "catering" ? "Catering Checkout" : "Delivery Checkout"}
                    </span>
                    <h1 className="mt-1 text-2xl font-bold text-gray-900">Review & Pay</h1>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        if (draft.flowType === "catering" && draft.returnPath) {
                            window.location.href = `${draft.returnPath}?step=3`;
                        } else {
                            router.back();
                        }
                    }}
                    className="rounded-lg border border-gray-300 px-3.5 py-2 text-xs font-semibold text-gray-700 hover:border-black"
                >
                    ← Back to Edit
                </button>
            </div>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                {/* Left: Customer Summary + Promo Code + Payment Gateway UI */}
                <div className="space-y-6 lg:col-span-7">
                    {/* Contact & Address Recap */}
                    <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                        <h2 className="text-base font-bold text-gray-900">
                            {isSelfPickup ? "Contact & Pickup Details" : "Contact & Delivery Details"}
                        </h2>
                        <div className="mt-3 space-y-1.5 text-sm text-gray-600">
                            <p>
                                <span className="font-medium text-gray-900">{draft.customerName}</span> •{" "}
                                {draft.customerPhone} • {draft.customerEmail}
                            </p>
                            {isSelfPickup ? (
                                <p>
                                    <span className="font-medium text-gray-900">Pickup:</span>{" "}
                                    3015 Bedok North Street 5, #04-03, Shimei East Kitchen, Singapore 486350
                                </p>
                            ) : (
                                <p>
                                    <span className="font-medium text-gray-900">Delivery:</span>{" "}
                                    {draft.deliveryAddress}
                                </p>
                            )}
                        </div>
                    </section>

                    {/* Promo Code */}
                    <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                        <h2 className="text-base font-bold text-gray-900">Promo Code</h2>
                        {appliedPromo ? (
                            <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm">
                                <div>
                                    <span className="font-semibold text-emerald-900">
                                        {appliedPromo.code}
                                    </span>{" "}
                                    applied (−${appliedPromo.discountAmount.toFixed(2)})
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setAppliedPromo(null);
                                        setPromoInput("");
                                    }}
                                    className="text-xs font-semibold text-emerald-800 underline"
                                >
                                    Remove
                                </button>
                            </div>
                        ) : (
                            <div className="mt-3 flex gap-2">
                                <input
                                    type="text"
                                    placeholder="Enter promo code"
                                    value={promoInput}
                                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                                    className="flex-1 rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm uppercase focus:border-black focus:outline-none"
                                />
                                <button
                                    type="button"
                                    disabled={applyingPromo || !promoInput.trim()}
                                    onClick={handleApplyPromo}
                                    className="rounded-xl bg-black px-5 py-2.5 text-sm font-semibold text-white disabled:bg-gray-300"
                                >
                                    {applyingPromo ? "Checking..." : "Apply"}
                                </button>
                            </div>
                        )}
                        {promoError && <p className="mt-2 text-xs text-red-600">{promoError}</p>}
                    </section>

                    {/* Payment Method & Embedded Gateway */}
                    <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                        <h2 className="text-base font-bold text-gray-900">Payment Method</h2>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => setPaymentMethod("card")}
                                className={`rounded-xl border p-4 text-left transition ${paymentMethod === "card"
                                    ? "border-black bg-gray-50 ring-1 ring-black"
                                    : "border-gray-200 hover:border-gray-400"
                                    }`}
                            >
                                <div className="text-sm font-bold text-gray-900">Credit / Debit Card</div>
                                <div className="mt-0.5 text-xs text-gray-500">Visa, Mastercard, Amex</div>
                            </button>
                            <button
                                type="button"
                                onClick={() => setPaymentMethod("paynow")}
                                className={`rounded-xl border p-4 text-left transition ${paymentMethod === "paynow"
                                    ? "border-black bg-gray-50 ring-1 ring-black"
                                    : "border-gray-200 hover:border-gray-400"
                                    }`}
                            >
                                <div className="text-sm font-bold text-gray-900">PayNow</div>
                                <div className="mt-0.5 text-xs text-gray-500">Instant QR bank transfer</div>
                            </button>
                        </div>

                        {/* Mount Stripe PaymentElement or HitPay UI here */}
                        <div className="mt-5 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-xs text-gray-600">
                            {paymentMethod === "card"
                                ? "Embedded Card input mounts here (Stripe Elements / HitPay)."
                                : "PayNow QR code mounts here upon clicking Pay Now."}
                        </div>

                        {payError && (
                            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                                {payError}
                            </div>
                        )}

                        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleSimulatePayment("success")}
                                className="w-full cursor-pointer rounded-xl bg-emerald-600 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:bg-gray-300"
                            >
                                {submitting
                                    ? "Processing..."
                                    : `Test: Payment Succeeds ($${finalGrandTotal.toFixed(2)})`}
                            </button>

                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleSimulatePayment("failed")}
                                className="w-full cursor-pointer rounded-xl border border-red-300 bg-red-50 py-3.5 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                            >
                                Test: Payment Fails
                            </button>
                        </div>
                    </section>
                </div>

                {/* Right: Order Breakdown */}
                <aside className="lg:col-span-5">
                    <div className="sticky top-6 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
                        <h2 className="border-b border-gray-100 pb-3 text-base font-bold text-gray-900">
                            Order Summary
                        </h2>

                        <ul className="mt-4 space-y-3 border-b border-gray-100 pb-4 text-sm">
                            {draft.items.map((item) => (
                                <li key={item.id} className="flex justify-between gap-3">
                                    <div>
                                        <p className="font-medium text-gray-900">{item.title}</p>
                                        {item.subtitle && (
                                            <p className="text-xs text-gray-500">{item.subtitle}</p>
                                        )}
                                    </div>
                                    <span className="shrink-0 font-semibold text-gray-900">
                                        ${item.lineTotal.toFixed(2)}
                                    </span>
                                </li>
                            ))}
                        </ul>

                        <dl className="mt-4 space-y-2 text-sm">
                            <div className="flex justify-between text-gray-600">
                                <dt>Subtotal</dt>
                                <dd>${draft.subtotal.toFixed(2)}</dd>
                            </div>
                            {discountAmount > 0 && appliedPromo && (
                                <div className="flex justify-between text-emerald-700">
                                <span>Promo Discount ({appliedPromo.code})</span>
                                <span className="font-medium">−${discountAmount.toFixed(2)}</span>
                                </div>
                            )}
                            {(draft.surcharges || []).map((s) => (
                                <div key={s.label} className="flex justify-between text-amber-700">
                                    <dt>{s.label}</dt>
                                    <dd>+${s.amount.toFixed(2)}</dd>
                                </div>
                            ))}
                            {draft.deliveryFee > 0 && (
                                <div className="flex justify-between text-gray-600">
                                    <dt>Delivery Fee</dt>
                                    <dd>${draft.deliveryFee.toFixed(2)}</dd>
                                </div>
                            )}
                            {draft.serviceCharge > 0 && (
                                <div className="flex justify-between text-gray-600">
                                    <dt>Service Charge (10%)</dt>
                                    <dd>${draft.serviceCharge.toFixed(2)}</dd>
                                </div>
                            )}
                            {recalculatedGst > 0 && (
                                <div className="flex justify-between text-gray-600">
                                    <dt>GST (9%)</dt>
                                    <dd>${recalculatedGst.toFixed(2)}</dd>
                                </div>
                            )}
                            <div className="flex justify-between border-t border-gray-200 pt-3 text-base font-bold text-gray-900">
                                <dt>Grand Total</dt>
                                <dd>${finalGrandTotal.toFixed(2)}</dd>
                            </div>
                        </dl>
                    </div>
                </aside>
            </div>
        </main>
    );
}

export default function CustomCheckoutPage() {
    return (
        <Suspense
            fallback={
                <main className="mx-auto max-w-2xl px-4 py-20 text-center text-sm text-gray-600">
                    Loading checkout...
                </main>
            }
        >
            <CheckoutContent />
        </Suspense>
    );
}