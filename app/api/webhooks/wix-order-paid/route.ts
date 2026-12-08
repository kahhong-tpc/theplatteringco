// app/api/webhooks/wix-order-paid/route.ts
import { NextRequest, NextResponse } from "next/server";
import { awardPointsForOrder, type LoyaltyOrderType } from "@/lib/loyalty";

function parseWixWebhookBody(rawBody: string): any {
  const trimmed = rawBody.trim();
  if (!trimmed) {
    throw new Error("Empty webhook request body");
  }

  // Case 1: Standard JSON payload (e.g. Wix Automations or local test POST)
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed);
  }

  // Case 2: Signed JWT string sent by Wix Webhooks
  const parts = trimmed.split(".");
  if (parts.length === 3) {
    const decoded = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    );
    return typeof decoded.data === "string"
      ? JSON.parse(decoded.data)
      : decoded;
  }

  throw new Error("Unsupported webhook payload format");
}

function detectOrderType(order: any, payload: any): LoyaltyOrderType {
  // 1. Explicit custom/external markers (if set by your delivery checkout)
  const explicitType = String(
    order?.orderType ||
      payload?.orderType ||
      order?.channelInfo?.externalOrderId ||
      order?.buyerNote ||
      ""
  ).toLowerCase();

  if (explicitType.includes("delivery") || explicitType.startsWith("dlv")) {
    return "Delivery";
  }
  if (explicitType.includes("catering") || explicitType.startsWith("cat")) {
    return "Catering";
  }

  // 2. Check customFields on the Wix eCom order (e.g. Delivery Date / Delivery Time)
  const customFields: any[] = Array.isArray(order?.customFields)
    ? order.customFields
    : [];
  const hasDeliveryField = customFields.some((f) => {
    const label = String(f?.title || f?.translatedTitle || "").toLowerCase();
    return label.includes("delivery");
  });
  if (hasDeliveryField) {
    return "Delivery";
  }

  // 3. Check line items (e.g. standard delivery fee line item or "[Delivery]" product/collection)
  const lineItems: any[] = Array.isArray(order?.lineItems)
    ? order.lineItems
    : [];
  const hasDeliveryLineItem = lineItems.some((item) => {
    const itemName = String(
      item?.productName?.original || item?.name || ""
    ).toLowerCase();
    return (
      itemName.includes("[delivery]") ||
      itemName.includes("standard delivery") ||
      itemName.includes("delivery fee")
    );
  });
  if (hasDeliveryLineItem) {
    return "Delivery";
  }

  return "Catering";
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const payload = parseWixWebhookBody(rawBody);

    // Support both nested Wix eCom event shapes and direct order payloads
    const order =
      payload?.data?.order ||
      payload?.entity ||
      payload?.order ||
      payload;

    const orderId = order?._id || order?.id;
    const orderNumber = order?.number ? String(order.number) : undefined;
    const memberId = order?.buyerInfo?.memberId;
    const email = order?.buyerInfo?.email || "";
    const contact =
      order?.billingInfo?.contactDetails ||
      order?.shippingInfo?.logistics?.shippingDestination?.contactDetails;
    const name =
      [contact?.firstName, contact?.lastName]
        .filter(Boolean)
        .join(" ")
        .trim() || email;

    const totalPaid = Number(
      order?.priceSummary?.total?.amount ??
        order?.balanceSummary?.paid?.amount ??
        0
    );

    const orderType = detectOrderType(order, payload);

    if (!orderId) {
      return NextResponse.json(
        { error: "Missing orderId in webhook payload" },
        { status: 400 }
      );
    }

    if (!memberId) {
      // Guest checkout without a logged-in member session
      return NextResponse.json({
        received: true,
        awarded: false,
        reason: "Guest order (no buyerInfo.memberId attached)",
      });
    }

    const result = await awardPointsForOrder({
      memberId,
      name,
      email,
      orderId,
      orderNumber,
      totalPaid,
      orderType,
    });

    return NextResponse.json({ received: true, orderType, ...result });
  } catch (err: any) {
    console.error("Wix Order Paid webhook error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to process order-paid webhook" },
      { status: 400 }
    );
  }
}