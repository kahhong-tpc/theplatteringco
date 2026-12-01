import { NextRequest, NextResponse } from "next/server";
import { AppStrategy, createClient } from "@wix/sdk";
import { orders } from "@wix/ecom";

function formatSpkiPublicKey(rawKey?: string): string {
  if (!rawKey) {
    throw new Error("Missing WIX_WEBHOOK_PUBLIC_KEY in environment variables");
  }

  // Strip surrounding quotes, literal "\n", and whitespace to isolate the Base64 body
  const cleanedBody = rawKey
    .replace(/^["']|["']$/g, "")
    .replace(/\\n/g, "")
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");

  // Re-wrap into standard 64-character PEM lines
  const lines = cleanedBody.match(/.{1,64}/g) || [];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join("\n")}\n-----END PUBLIC KEY-----`;
}

const client = createClient({
  auth: AppStrategy({
    appId: process.env.WIX_APP_ID!,
    publicKey: formatSpkiPublicKey(process.env.WIX_WEBHOOK_PUBLIC_KEY),
  }),
  modules: { orders },
});

// Register the Order Approved handler once at module level
client.orders.onOrderApproved(async (event) => {
  // @wix/ecom SDK passes the payload under event.data (or event.data.order)
  const rawData = event.data as any;
  const order = rawData?.order ?? rawData;

  if (!order) {
    console.warn("[Wix Order Approved] Received empty order payload:", event);
    return;
  }

  const items = (order.lineItems || []).map((item: any) => ({
    sku: item.physicalProperties?.sku || item.sku || "",
    name: item.productName?.original || "",
    quantity: item.quantity || 1,
    unitPrice: Number(item.price?.amount || 0),
  }));

  const payload = {
    wixOrderId: order._id,
    orderNumber: order.number,
    instanceId: event.metadata.instanceId,
    paidAt: new Date().toISOString(),
    customer: {
      name: `${order.billingInfo?.contactDetails?.firstName || ""} ${
        order.billingInfo?.contactDetails?.lastName || ""
      }`.trim(),
      email: order.buyerInfo?.email || "",
      phone: order.billingInfo?.contactDetails?.phone || "",
    },
    buyerNote: order.buyerNote || "",
    items,
    totals: {
      subtotal: Number(order.priceSummary?.subtotal?.amount || 0),
      shipping: Number(order.priceSummary?.shipping?.amount || 0),
      tax: Number(order.priceSummary?.tax?.amount || 0),
      grandTotal: Number(order.priceSummary?.total?.amount || 0),
    },
  };

  console.log("[Wix Order Approved] Formatted payload:", JSON.stringify(payload, null, 2));

  const invUrl = process.env.INVENTORY_SYSTEM_WEBHOOK_URL?.trim();
  const invKey = process.env.INVENTORY_SYSTEM_API_KEY?.trim();

  // Safe no-op when INVENTORY_SYSTEM_WEBHOOK_URL is blank
  if (!invUrl) {
    console.log("[Wix Order Approved] INVENTORY_SYSTEM_WEBHOOK_URL not set; skipping forward.");
    return;
  }

  const res = await fetch(invUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(invKey ? { Authorization: `Bearer ${invKey}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Inventory API responded with ${res.status}`);
  }
});

export async function POST(req: NextRequest) {
  try {
    // Equivalent to express.text() — Wix sends a raw signed JWT string
    const rawJwt = await req.text();
    await client.webhooks.process(rawJwt);

    // Must return 200 within 1,250 ms so Wix does not retry
    return new NextResponse(null, { status: 200 });
  } catch (err) {
    console.error("[Wix Webhook] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook error" },
      { status: 500 }
    );
  }
}