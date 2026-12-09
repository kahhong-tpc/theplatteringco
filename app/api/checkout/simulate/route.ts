// app/api/checkout/simulate/route.ts
import { NextRequest, NextResponse } from "next/server";
import { awardPointsForOrder, type LoyaltyOrderType } from "@/lib/loyalty";

export async function POST(req: NextRequest) {
  try {
    const {
      outcome, // "success" | "failed"
      referenceId,
      flowType, // "catering" | "delivery"
      amount,
      paymentMethod,
      promoCode = "",
      discountAmount = 0,
      orderPayload = {},
    } = await req.json();

    if (outcome === "failed") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Simulated payment declined by bank. Please try another payment method.",
        },
        { status: 402 }
      );
    }

    if (promoCode && orderPayload?.customerEmail) {
        await fetch("https://www.wixapis.com/wix-data/v2/items", {
            method: "POST",
            headers: {
            Authorization: process.env.WIX_API_KEY || "",
            "wix-site-id": process.env.WIX_SITE_ID || "",
            "Content-Type": "application/json",
            },
            body: JSON.stringify({
            dataCollectionId: "PromoRedemptions",
            dataItem: {
                data: {
                    code: promoCode.trim().toUpperCase(),
                    customerEmail: orderPayload.customerEmail.trim().toLowerCase(),
                    orderId: referenceId,
                    redeemedAt: { $date: new Date().toISOString() },
                },
            },
            }),
        });
    }

    const numericAmount = Number(amount) || 0;
    const orderType: LoyaltyOrderType =
      flowType === "delivery" ? "Delivery" : "Catering";
    const checkoutId = String(orderPayload.checkoutId || referenceId).trim();

    // 1. Award loyalty points if a logged-in member placed the order
    let loyaltyResult: any = null;
    let earnedPoints = 0;

    if (orderPayload?.memberId && numericAmount > 0) {
      loyaltyResult = await awardPointsForOrder({
        memberId: orderPayload.memberId,
        name: orderPayload.customerName || "",
        email: orderPayload.customerEmail || "",
        orderId: checkoutId,
        orderNumber: checkoutId,
        totalPaid: numericAmount,
        orderType,
      });

      earnedPoints = Number(
        loyaltyResult?.pointsEarned ??
          loyaltyResult?.points ??
          Math.floor(numericAmount)
      );
    }

    // 2. Call your existing /api/orders route so PDFs (Quotation, Invoice, Receipt) are generated & saved
    const origin = new URL(req.url).origin;
    const orderRes = await fetch(`${origin}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...orderPayload,
        title: checkoutId, // Order ID stored in Wix CMS `title` field (no separate `orderId`)
        checkoutId,
        orderType,
        promoCode: String(promoCode || orderPayload.promoCode || "").trim(),
        discountAmount: Number(discountAmount || orderPayload.discountAmount || 0),
        surchargesSummary: Array.isArray(orderPayload.surchargesSummary)
          ? orderPayload.surchargesSummary
          : [],
        menuSelections: orderPayload.menuSelections ?? [],
        grandTotal: numericAmount,
        pointsEarned: earnedPoints,
        paymentMethod: paymentMethod === "paynow" ? "PayNow" : "Credit Card",
        paidDate: new Date().toISOString(),
        status: "Confirmed",
      }),
    });

    if (!orderRes.ok) {
      const errData = await orderRes.json().catch(() => ({}));
      throw new Error(errData.error || "Failed to record order and PDFs");
    }

    return NextResponse.json({
      success: true,
      referenceId: checkoutId,
      orderType,
      pointsEarned: earnedPoints,
      loyalty: loyaltyResult,
    });
  } catch (err: any) {
    console.error("POST /api/checkout/simulate error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to simulate payment" },
      { status: 500 }
    );
  }
}