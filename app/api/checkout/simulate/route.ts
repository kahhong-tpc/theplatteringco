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

    const cleanPromoCode = String(promoCode || "").trim().toUpperCase();
    const cleanEmail = String(orderPayload?.customerEmail || "")
      .trim()
      .toLowerCase();

    if (cleanPromoCode && cleanEmail) {
      // 1a. Record per-customer redemption
      const redRes = await fetch("https://www.wixapis.com/wix-data/v2/items", {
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
              code: cleanPromoCode,
              customerEmail: cleanEmail,
              orderId: referenceId,
              redeemedAt: new Date().toISOString(),
            },
          },
        }),
      });

      if (!redRes.ok) {
        console.error(
          "PromoRedemptions insert failed:",
          redRes.status,
          await redRes.text()
        );
      }

      // 1b. Increment global usedCount on PromoCodes
      const promoQueryRes = await fetch(
        "https://www.wixapis.com/wix-data/v2/items/query",
        {
          method: "POST",
          headers: {
            Authorization: process.env.WIX_API_KEY || "",
            "wix-site-id": process.env.WIX_SITE_ID || "",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            dataCollectionId: "PromoCodes",
            query: {
              filter: { code: { $eq: cleanPromoCode } },
              paging: { limit: 1 },
            },
          }),
        }
      );

      if (promoQueryRes.ok) {
        const promoQueryData = await promoQueryRes.json();
        const promoItem = promoQueryData?.dataItems?.[0];
        if (promoItem?.id && promoItem?.data) {
          const nextUsedCount = Number(promoItem.data.usedCount || 0) + 1;
          await fetch(
            `https://www.wixapis.com/wix-data/v2/items/${promoItem.id}`,
            {
              method: "PUT",
              headers: {
                Authorization: process.env.WIX_API_KEY || "",
                "wix-site-id": process.env.WIX_SITE_ID || "",
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                dataCollectionId: "PromoCodes",
                dataItem: {
                  id: promoItem.id,
                  data: {
                    ...promoItem.data,
                    usedCount: nextUsedCount,
                  },
                },
              }),
            }
          );
        }
      }
    }

    const numericAmount = Number(amount) || 0;
    const orderType: LoyaltyOrderType =
      flowType === "delivery" ? "Delivery" : "Catering";
    const checkoutId = String(orderPayload.checkoutId || referenceId).trim();

    // 2. Award loyalty points if a logged-in member placed the order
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

    // 3. Save order & generate PDFs via /api/orders
    const origin = new URL(req.url).origin;
    const orderRes = await fetch(`${origin}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...orderPayload,
        title: checkoutId,
        checkoutId,
        orderType,
        promoCode: cleanPromoCode,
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