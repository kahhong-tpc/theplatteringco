// app/api/checkout/auto-promo/route.ts
import { NextResponse } from "next/server";

type BestPromo = {
  promoId: string;
  code: string;
  discountType: string;
  discountAmount: number;
};

export async function POST(req: Request) {
  try {
    const {
      flowType,
      subtotal = 0,
      customerEmail,
    }: {
      flowType?: "delivery" | "catering";
      subtotal?: number;
      customerEmail?: string;
    } = await req.json();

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
          filter: { active: { $eq: true } },
          paging: { limit: 50 },
        },
      }),
    });

    if (!cmsRes.ok) {
      const errText = await cmsRes.text();
      console.error("Wix auto-promo query failed:", cmsRes.status, errText);
      return NextResponse.json({ promo: null, reason: "wix_query_failed" });
    }

    const cmsData = await cmsRes.json();
    const records: any[] = cmsData?.dataItems || [];
    const now = Date.now();
    const orderSubtotal = Number(subtotal || 0);

    let bestPromo: BestPromo | null = null;

    for (const record of records) {
      const promo = record?.data;
      if (!promo || promo.active !== true) continue;

      const isAuto =
        promo.autoApply === true ||
        promo.autoapply === true ||
        promo.auto_apply === true;

      if (!isAuto) continue;

      const cleanCode = String(promo.code || "").trim().toUpperCase();
      if (!cleanCode) continue;

      // 1. Check start and end dates
      if (promo.startDate && now < new Date(promo.startDate).getTime()) continue;
      if (promo.endDate && now > new Date(promo.endDate).getTime()) continue;

      // 2. Check total redemption limit
      const usageLimit = Number(promo.usageLimit || 0);
      const usedCount = Number(promo.usedCount || 0);
      if (usageLimit > 0 && usedCount >= usageLimit) continue;

      // 3. Check category (delivery vs catering)
      const allowedFlow = (promo.flowCategory || "all").trim().toLowerCase();
      if (
        allowedFlow !== "all" &&
        flowType &&
        allowedFlow !== flowType.toLowerCase()
      ) {
        continue;
      }

      // 4. Check minimum subtotal
      const minSubtotal = Number(promo.minSubtotal || 0);
      if (minSubtotal > 0 && orderSubtotal < minSubtotal) continue;

      // 5. Check one-per-customer limit
      if (promo.onePerCustomer === true) {
        const email =
          typeof customerEmail === "string"
            ? customerEmail.trim().toLowerCase()
            : "";
        if (!email) continue;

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

        const redemptionData = redemptionRes.ok
          ? await redemptionRes.json()
          : null;
        if (redemptionData?.dataItems?.length > 0) continue;
      }

      // 6. Calculate discount
      let discountAmount = 0;
      const discountValue = Number(promo.discountValue || 0);

      if (promo.discountType === "fixed") {
        discountAmount = Math.min(discountValue, orderSubtotal);
      } else if (promo.discountType === "percentage") {
        const rawDiscount = (orderSubtotal * discountValue) / 100;
        const maxCap = Number(promo.maxCap || 0);
        discountAmount =
          maxCap > 0 ? Math.min(rawDiscount, maxCap) : rawDiscount;
      } else {
        continue;
      }

      discountAmount = Number(discountAmount.toFixed(2));

      if (
        discountAmount > 0 &&
        (!bestPromo || discountAmount > bestPromo.discountAmount)
      ) {
        bestPromo = {
          promoId: String(record.id || ""),
          code: cleanCode,
          discountType: String(promo.discountType),
          discountAmount,
        };
      }
    }

    return NextResponse.json({ promo: bestPromo });
  } catch (err) {
    console.error("auto-promo error:", err);
    return NextResponse.json({ promo: null });
  }
}