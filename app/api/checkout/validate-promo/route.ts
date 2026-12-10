// app/api/checkout/validate-promo/route.ts
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const {
      code,
      flowType,
      subtotal = 0,
      customerEmail,
    }: {
      code?: string;
      flowType?: "delivery" | "catering";
      subtotal?: number;
      customerEmail?: string;
    } = await req.json();

    if (typeof code !== "string" || !code.trim()) {
      return NextResponse.json(
        { error: "Please enter a promo code." },
        { status: 400 }
      );
    }

    const cleanCode = code.trim().toUpperCase();

    const cmsRes = await fetch("https://www.wixapis.com/wix-data/v2/items/query", {
      method: "POST",
      headers: {
        Authorization: process.env.WIX_API_KEY || "",
        "wix-site-id": process.env.WIX_SITE_ID || "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        dataCollectionId: "PromoCodes",
        query: {
          filter: { code: { $eq: cleanCode } },
          paging: { limit: 1 },
        },
      }),
    });

    if (!cmsRes.ok) {
      const errText = await cmsRes.text();
      console.error("Wix PromoCodes query failed:", cmsRes.status, errText);
      return NextResponse.json(
        { error: "Unable to verify promo code right now." },
        { status: 502 }
      );
    }

    const cmsData = await cmsRes.json();
    const record = cmsData?.dataItems?.[0];
    const promo = record?.data;

    if (!promo || promo.active !== true) {
      return NextResponse.json(
        { error: "Invalid or inactive promo code." },
        { status: 404 }
      );
    }

    // 1. Check start and end dates
    const now = Date.now();
    if (promo.startDate && now < new Date(promo.startDate).getTime()) {
      return NextResponse.json(
        { error: "This promo code is not active yet." },
        { status: 400 }
      );
    }
    if (promo.endDate && now > new Date(promo.endDate).getTime()) {
      return NextResponse.json(
        { error: "This promo code has expired." },
        { status: 400 }
      );
    }

    // 2. Check total redemption limit
    const usageLimit = Number(promo.usageLimit || 0);
    const usedCount = Number(promo.usedCount || 0);
    if (usageLimit > 0 && usedCount >= usageLimit) {
      return NextResponse.json(
        { error: "This promo code has reached its redemption limit." },
        { status: 400 }
      );
    }

    // 3. Check one-per-customer limit
    if (promo.onePerCustomer === true) {
      const email =
        typeof customerEmail === "string"
          ? customerEmail.trim().toLowerCase()
          : "";
      if (!email) {
        return NextResponse.json(
          { error: "Customer email is required to validate this promo code." },
          { status: 400 }
        );
      }

      const redemptionRes = await fetch(
        "https://www.wixapis.com/wix-data/v2/items/query",
        {
          method: "POST",
          headers: {
            Authorization: process.env.WIX_API_KEY || "",
            "wix-site-id": process.env.WIX_SITE_ID || "",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            dataCollectionId: "PromoRedemptions",
            query: {
              filter: {
                code: { $eq: cleanCode },
                customerEmail: { $eq: email },
              },
              paging: { limit: 1 },
            },
          }),
        }
      );

      if (!redemptionRes.ok) {
        console.error(
          "PromoRedemptions query failed:",
          redemptionRes.status,
          await redemptionRes.text()
        );
        return NextResponse.json(
          { error: "Unable to verify previous promo code usage." },
          { status: 502 }
        );
      }

      const redemptionData = await redemptionRes.json();
      if (redemptionData?.dataItems?.length > 0) {
        return NextResponse.json(
          { error: "This promo code has already been redeemed." },
          { status: 400 }
        );
      }
    }

    // 4. Check category (delivery vs catering)
    const allowedFlow = String(promo.flowCategory || "all").trim().toLowerCase();
    if (
      allowedFlow !== "all" &&
      flowType &&
      allowedFlow !== flowType.trim().toLowerCase()
    ) {
      return NextResponse.json(
        { error: `This code is only valid for ${allowedFlow} orders.` },
        { status: 400 }
      );
    }

    // 5. Check minimum subtotal
    const orderSubtotal = Number(subtotal || 0);
    const minSubtotal = Number(promo.minSubtotal || 0);
    if (minSubtotal > 0 && orderSubtotal < minSubtotal) {
      return NextResponse.json(
        { error: `Minimum subtotal of $${minSubtotal.toFixed(2)} required.` },
        { status: 400 }
      );
    }

    // 6. Calculate fixed amount or percentage discount
    let discountAmount = 0;
    const discountType = String(promo.discountType || "").trim().toLowerCase();
    const discountValue = Number(promo.discountValue || 0);

    if (discountType === "fixed") {
      discountAmount = Math.min(discountValue, orderSubtotal);
    } else if (discountType === "percentage") {
      const rawDiscount = (orderSubtotal * discountValue) / 100;
      const maxCap = Number(promo.maxCap || 0);
      discountAmount = maxCap > 0 ? Math.min(rawDiscount, maxCap) : rawDiscount;
    } else {
      console.error("[validate-promo] Unsupported discountType on promo:", promo);
      return NextResponse.json(
        { error: "Unsupported promo discount type." },
        { status: 400 }
      );
    }

    if (discountAmount <= 0) {
      console.error("[validate-promo] Calculated $0 discount on promo:", promo);
      return NextResponse.json(
        { error: "This promo code has no valid discount value configured." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      promoId: record.id,
      code: cleanCode,
      discountType,
      discountAmount: Number(discountAmount.toFixed(2)),
    });
  } catch (err) {
    console.error("validate-promo error:", err);
    return NextResponse.json(
      { error: "Unexpected error validating promo code." },
      { status: 500 }
    );
  }
}