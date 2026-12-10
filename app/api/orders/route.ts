// app/api/orders/route.ts
import { NextRequest, NextResponse } from "next/server";
import { wixAdminClient } from "@/lib/wixAdmin";
import {
  renderCateringPdfsToBuffers,
  type CateringCmsOrderData,
} from "@/lib/pdf/CateringDocumentTemplates";
import {
  renderDeliveryPdfsToBuffers,
  type DeliveryCmsOrderData,
  type DeliveryOrderLineItem,
} from "@/lib/pdf/DeliveryDocumentTemplates";
import { uploadPdfToWixMedia } from "@/lib/wixMediaUpload";

export const runtime = "nodejs";

// Change to "DeliveryOrders" if you created a separate CMS collection for delivery
const CATERING_COLLECTION_ID = "CateringOrders";
const DELIVERY_COLLECTION_ID = "CateringOrders";

function normalizeMenuSelections(
  raw: any
): Array<{ category: string; items: string[] }> {
  if (!raw) return [];

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return raw.trim() ? [{ category: "", items: [raw.trim()] }] : [];
    }
  }

  if (!Array.isArray(parsed) && typeof parsed === "object") {
    return Object.entries(parsed)
      .map(([category, val]) => {
        const list = Array.isArray(val) ? val : val ? [val] : [];
        const items = list
          .map((entry: any) =>
            typeof entry === "string"
              ? entry
              : entry?.title || entry?.name || entry?.item || entry?.label || ""
          )
          .filter(Boolean);
        return { category, items };
      })
      .filter((group) => group.items.length > 0);
  }

  if (Array.isArray(parsed)) {
    return parsed
      .map((entry: any) => {
        if (typeof entry === "string") {
          return { category: "", items: [entry] };
        }
        if (entry && typeof entry === "object") {
          const category =
            entry.category ||
            entry.course ||
            entry.group ||
            entry.slotName ||
            "";
          if (Array.isArray(entry.items)) {
            const items = entry.items
              .map((i: any) =>
                typeof i === "string"
                  ? i
                  : i?.title || i?.name || i?.item || ""
              )
              .filter(Boolean);
            return { category, items };
          }
          const singleItem =
            entry.item ||
            entry.title ||
            entry.name ||
            entry.dish ||
            entry.label ||
            "";
          return { category, items: singleItem ? [singleItem] : [] };
        }
        return { category: "", items: [] };
      })
      .filter((group) => group.items.length > 0);
  }

  return [];
}

function normalizeAddOnsSummary(
  raw: any
): Array<{ name: string; quantity: number; price: number }> {
  if (!raw) return [];

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return raw.trim()
        ? [{ name: raw.trim(), quantity: 1, price: 0 }]
        : [];
    }
  }

  const extractItem = (
    entry: any,
    fallbackKey = ""
  ): { name: string; quantity: number; price: number } | null => {
    if (typeof entry === "string") {
      return entry.trim()
        ? { name: entry.trim(), quantity: 1, price: 0 }
        : null;
    }
    if (typeof entry === "number") {
      return entry > 0 && fallbackKey
        ? { name: fallbackKey, quantity: entry, price: 0 }
        : null;
    }
    if (entry && typeof entry === "object") {
      const firstStringVal = Object.entries(entry).find(
        ([k, v]) =>
          typeof v === "string" &&
          v.trim().length > 0 &&
          !["_id", "id", "addOnId", "groupTitle", "pricingType", "barStartTime"].includes(k)
      )?.[1] as string | undefined;

      const baseTitle = String(
        entry.optionTitle ??
          entry.name ??
          entry.title ??
          entry.addOnTitle ??
          entry.addOnName ??
          entry.productName ??
          entry.label ??
          entry.item ??
          firstStringVal ??
          fallbackKey ??
          ""
      ).trim();

      const groupPrefix =
        entry.groupTitle &&
        entry.groupTitle !== "Add-On" &&
        entry.groupTitle !== baseTitle
          ? `${entry.groupTitle}: `
          : "";

      const pickedSuffix =
        Array.isArray(entry.pickedDetails) && entry.pickedDetails.length > 0
          ? ` (${entry.pickedDetails.join(", ")})`
          : typeof entry.pickedDetails === "string" && entry.pickedDetails.trim()
          ? ` (${entry.pickedDetails.trim()})`
          : "";

      const name = baseTitle ? `${groupPrefix}${baseTitle}${pickedSuffix}` : "";

      const quantity = Number(
        entry.quantity ?? entry.qty ?? entry.count ?? entry.pax ?? 1
      );
      const price = Number(
        entry.lineTotal ??
          entry.price ??
          entry.total ??
          entry.totalPrice ??
          entry.subtotal ??
          entry.unitPrice ??
          entry.amount ??
          0
      );

      if (!name) return null;
      return { name, quantity: quantity > 0 ? quantity : 1, price };
    }
    return null;
  };

  if (!Array.isArray(parsed) && typeof parsed === "object") {
    return Object.entries(parsed)
      .map(([key, val]) => extractItem(val, key))
      .filter(Boolean) as Array<{
      name: string;
      quantity: number;
      price: number;
    }>;
  }

  if (Array.isArray(parsed)) {
    return parsed
      .map((entry) => extractItem(entry))
      .filter(Boolean) as Array<{
      name: string;
      quantity: number;
      price: number;
    }>;
  }

  return [];
}

function normalizeDeliveryItems(raw: any): DeliveryOrderLineItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry: any) => {
      const name = String(entry?.name || entry?.title || "Delivery Item").trim();
      const qty = Math.max(1, Number(entry?.quantity || 1));
      const unitPrice = Number(entry?.unitPrice ?? entry?.price ?? 0);
      const lineTotal = Number(
        entry?.lineTotal ?? Number((unitPrice * qty).toFixed(2))
      );

      return {
        name,
        variantTitle: entry?.variantTitle
          ? String(entry.variantTitle).trim()
          : undefined,
        choices:
          entry?.choices && typeof entry.choices === "object"
            ? entry.choices
            : undefined,
        quantity: qty,
        unitPrice,
        lineTotal,
      };
    })
    .filter((item) => Boolean(item.name));
}

// GET /api/orders?email=alex@company.com OR ?checkoutId=CAT-123
export async function GET(req: NextRequest) {
  try {
    const checkoutId = req.nextUrl.searchParams.get("checkoutId")?.trim();
    const email = req.nextUrl.searchParams.get("email")?.trim().toLowerCase();

    if (!checkoutId && !email) {
      return NextResponse.json({ orders: [], order: null }, { status: 200 });
    }

    let query = wixAdminClient.items.query(CATERING_COLLECTION_ID);
    if (checkoutId) {
      query = query.eq("checkoutId", checkoutId).limit(1);
    } else if (email) {
      query = query.eq("customerEmail", email).descending("_createdDate").limit(100);
    }

    const res = await query.find();

    const orders = (res.items || []).map((item: any) => {
      const data = item.data || item;
      const resolvedOrderType =
        data.orderType ||
        (String(data.title || "").toUpperCase().startsWith("DEL-")
          ? "DELIVERY"
          : "CATERING");

      return {
        _id: item._id,
        _createdDate: item._createdDate,
        ...data,
        orderType: resolvedOrderType,
        orderId: data.title || data.checkoutId || item._id,
        eventDate: data.eventDate ? String(data.eventDate).slice(0, 10) : "",
        eventTime:
          resolvedOrderType === "DELIVERY"
            ? String(data.eventTime || "")
            : data.eventTime
            ? String(data.eventTime).slice(0, 5)
            : "",
        menuSelections: normalizeMenuSelections(data.menuSelections),
        addOnsSummary: normalizeAddOnsSummary(data.addOnsSummary),
      };
    });

    return NextResponse.json({
      orders,
      order: orders[0] || null,
    });
  } catch (err: any) {
    console.error("GET /api/orders error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to load orders" },
      { status: 500 }
    );
  }
}

// POST /api/orders
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { checkoutId, customerEmail } = body;

    if (!checkoutId || !customerEmail) {
      return NextResponse.json(
        { error: "Missing checkoutId or customerEmail" },
        { status: 400 }
      );
    }

    const isDeliveryOrder =
      String(body.orderType || "").toUpperCase() === "DELIVERY" ||
      (Array.isArray(body.items) && body.items.length > 0);

    const targetCollection = isDeliveryOrder
      ? DELIVERY_COLLECTION_ID
      : CATERING_COLLECTION_ID;

    // Prevent duplicate records if Step 4 refreshes
    const existing = await wixAdminClient.items
      .query(targetCollection)
      .eq("checkoutId", String(checkoutId))
      .limit(1)
      .find();

    if (existing.items && existing.items.length > 0) {
      return NextResponse.json({
        saved: true,
        duplicate: true,
        order: existing.items[0],
      });
    }

    const orderId = String(body.orderId || checkoutId).trim();

    const normalizedPaymentMethod = body.paymentMethod
      ? String(body.paymentMethod).trim()
      : "Credit Card";

    const paidDateStr =
      normalizedPaymentMethod === "Corporate Invoice"
        ? ""
        : new Date().toLocaleDateString("en-SG", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          });

    // =========================================================================
    // BRANCH A: REGULAR DELIVERY ORDER
    // =========================================================================
    if (isDeliveryOrder) {
      const normalizedDeliveryDate = body.deliveryDate
        ? String(body.deliveryDate).slice(0, 10)
        : "";
      const normalizedTimeSlot = body.timeSlot
        ? String(body.timeSlot).trim()
        : "";
      const deliveryItems = normalizeDeliveryItems(body.items);

      const recordPayload = {
        title: orderId,
        orderType: "DELIVERY",
        checkoutId: String(checkoutId),
        memberId: body.memberId ? String(body.memberId).trim() : "",
        customerEmail: String(customerEmail).trim().toLowerCase(),
        customerName: body.customerName ? String(body.customerName).trim() : "",
        customerPhone: body.customerPhone
          ? String(body.customerPhone).trim()
          : "",
        packageTitle:
          deliveryItems.length === 1
            ? deliveryItems[0].name
            : `Delivery Order (${deliveryItems.length} items)`,
        pax: deliveryItems.reduce((sum, item) => sum + item.quantity, 0),
        eventDate: normalizedDeliveryDate,
        eventTime: normalizedTimeSlot,
        deliveryAddress: body.deliveryAddress
          ? String(body.deliveryAddress).trim()
          : "",
        billingAddress: body.billingAddress
          ? String(body.billingAddress).trim()
          : body.deliveryAddress
          ? String(body.deliveryAddress).trim()
          : "",
        billingContactName: body.billingContactName
          ? String(body.billingContactName).trim()
          : body.customerName
          ? String(body.customerName).trim()
          : "",
        billingContactEmail: body.billingContactEmail
          ? String(body.billingContactEmail).trim().toLowerCase()
          : String(customerEmail).trim().toLowerCase(),
        billingContactPhone: body.billingContactPhone
          ? String(body.billingContactPhone).trim()
          : body.customerPhone
          ? String(body.customerPhone).trim()
          : "",
        menuSelections: deliveryItems,
        addOnsSummary: deliveryItems.map((item) => ({
          name: item.variantTitle
            ? `${item.name} (${item.variantTitle})`
            : item.name,
          quantity: item.quantity,
          price: item.lineTotal,
        })),
        promoCode: body.promoCode ? String(body.promoCode).trim() : "",
        discountAmount: Number(body.discountAmount || 0),
        surchargesSummary: Array.isArray(body.surchargesSummary)
          ? body.surchargesSummary
          : [],
        subtotal: Number(body.subtotal || 0),
        deliveryFee: Number(body.deliveryFee || 0),
        serviceCharge: Number(body.serviceCharge || 0),
        gstAmount: Number(body.gstAmount || 0),
        grandTotal: Number(body.grandTotal || 0),
        pointsEarned: Number(body.pointsEarned || 0),
        paymentMethod: normalizedPaymentMethod,
        paidDate: paidDateStr,
        status: body.status || "Confirmed",
        contact2Name: body.contact2Name ? String(body.contact2Name).trim() : "",
        contact2Phone: body.contact2Phone
          ? String(body.contact2Phone).trim()
          : "",
        deliveryNotes: body.deliveryNotes
          ? String(body.deliveryNotes).trim()
          : "",
      };

      const inserted = await wixAdminClient.items.insert(
        targetCollection,
        recordPayload
      );

      const insertedId = String(inserted._id || orderId);
      const createdDateStr = inserted._createdDate
        ? new Date(inserted._createdDate).toISOString()
        : new Date().toISOString();

      const pdfData: DeliveryCmsOrderData = {
        _id: insertedId,
        _createdDate: createdDateStr,
        orderNumber: orderId,
        checkoutId: String(checkoutId),
        customerName: recordPayload.customerName,
        customerEmail: recordPayload.customerEmail,
        customerPhone: recordPayload.customerPhone,
        contact2Name: recordPayload.contact2Name,
        contact2Phone: recordPayload.contact2Phone,
        deliveryNotes: recordPayload.deliveryNotes,
        billingContactName: recordPayload.billingContactName,
        billingContactEmail: recordPayload.billingContactEmail,
        billingContactPhone: recordPayload.billingContactPhone,
        billingAddress: recordPayload.billingAddress,
        deliveryAddress: recordPayload.deliveryAddress,
        deliveryDate: normalizedDeliveryDate,
        timeSlot: normalizedTimeSlot,
        items: deliveryItems,
        promoCode: recordPayload.promoCode,
        discountAmount: recordPayload.discountAmount,
        subtotal: recordPayload.subtotal,
        deliveryFee: recordPayload.deliveryFee,
        serviceCharge: recordPayload.serviceCharge,
        gstAmount: recordPayload.gstAmount,
        grandTotal: recordPayload.grandTotal,
        paymentMethod: normalizedPaymentMethod,
        paidDate: paidDateStr || undefined,
      };

      const { quotationBuffer, invoiceBuffer, receiptBuffer } =
        await renderDeliveryPdfsToBuffers(pdfData);

      const [quotationFile, invoiceFile, receiptFile] = await Promise.all([
        uploadPdfToWixMedia({
          pdfBuffer: quotationBuffer,
          fileName: `QUO-DEL-${orderId}.pdf`,
        }),
        uploadPdfToWixMedia({
          pdfBuffer: invoiceBuffer,
          fileName: `INV-DEL-${orderId}.pdf`,
        }),
        uploadPdfToWixMedia({
          pdfBuffer: receiptBuffer,
          fileName: `REC-DEL-${orderId}.pdf`,
        }),
      ]);

      const updated = await wixAdminClient.items.update(targetCollection, {
        ...recordPayload,
        _id: insertedId,
        quotationUrl: quotationFile.fileUrl,
        invoiceUrl: invoiceFile.fileUrl,
        receiptUrl: receiptFile.fileUrl,
      });

      return NextResponse.json({
        saved: true,
        order: updated,
        quotationUrl: quotationFile.fileUrl,
        invoiceUrl: invoiceFile.fileUrl,
        receiptUrl: receiptFile.fileUrl,
      });
    }

    // =========================================================================
    // BRANCH B: CATERING ORDER (EXISTING FLOW)
    // =========================================================================
    const normalizedEventDate = body.eventDate
      ? String(body.eventDate).slice(0, 10)
      : undefined;

    const normalizedEventTime = body.eventTime
      ? String(body.eventTime).trim()
      : undefined;

    const recordPayload = {
      title: orderId,
      orderType: "CATERING",
      checkoutId: String(checkoutId),
      memberId: body.memberId ? String(body.memberId).trim() : "",
      customerEmail: String(customerEmail).trim().toLowerCase(),
      customerName: body.customerName ? String(body.customerName).trim() : "",
      customerPhone: body.customerPhone ? String(body.customerPhone).trim() : "",
      packageTitle: body.packageTitle ? String(body.packageTitle).trim() : "",
      pax: Number(body.pax || 0),
      eventDate: normalizedEventDate,
      eventTime: normalizedEventTime,
      deliveryAddress: body.deliveryAddress
        ? String(body.deliveryAddress).trim()
        : "",
      billingAddress: body.billingAddress
        ? String(body.billingAddress).trim()
        : body.deliveryAddress
        ? String(body.deliveryAddress).trim()
        : "",
      billingContactName: body.billingContactName
        ? String(body.billingContactName).trim()
        : body.customerName
        ? String(body.customerName).trim()
        : "",
      billingContactEmail: body.billingContactEmail
        ? String(body.billingContactEmail).trim().toLowerCase()
        : String(customerEmail).trim().toLowerCase(),
      billingContactPhone: body.billingContactPhone
        ? String(body.billingContactPhone).trim()
        : body.customerPhone
        ? String(body.customerPhone).trim()
        : "",
      menuSelections: normalizeMenuSelections(body.menuSelections),
      presentationTitle: body.presentationTitle
        ? String(body.presentationTitle).trim()
        : "",
      addOnsSummary: normalizeAddOnsSummary(body.addOnsSummary),
      promoCode: body.promoCode ? String(body.promoCode).trim() : "",
      discountAmount: Number(body.discountAmount || 0),
      surchargesSummary: Array.isArray(body.surchargesSummary)
        ? body.surchargesSummary
        : [],
      subtotal: Number(body.subtotal || 0),
      deliveryFee: Number(body.deliveryFee || 0),
      serviceCharge: Number(body.serviceCharge || 0),
      gstAmount: Number(body.gstAmount || 0),
      grandTotal: Number(body.grandTotal || 0),
      pointsEarned: Number(body.pointsEarned || 0),
      paymentMethod: normalizedPaymentMethod,
      paidDate: paidDateStr,
      status: body.status || "Confirmed",
      contact2Name: body.contact2Name ? String(body.contact2Name).trim() : "",
      contact2Phone: body.contact2Phone ? String(body.contact2Phone).trim() : "",
      deliveryNotes: body.deliveryNotes ? String(body.deliveryNotes).trim() : "",
    };

    const inserted = await wixAdminClient.items.insert(
      targetCollection,
      recordPayload
    );

    const insertedId = String(inserted._id || orderId);
    const createdDateStr = inserted._createdDate
      ? new Date(inserted._createdDate).toISOString()
      : new Date().toISOString();

    const pdfData: CateringCmsOrderData = {
      _id: insertedId,
      _createdDate: createdDateStr,
      orderNumber: orderId,
      checkoutId: String(checkoutId),
      customerName: recordPayload.customerName,
      customerEmail: recordPayload.customerEmail,
      customerPhone: recordPayload.customerPhone,
      contact2Name: recordPayload.contact2Name,
      contact2Phone: recordPayload.contact2Phone,
      deliveryNotes: recordPayload.deliveryNotes,
      billingContactName: recordPayload.billingContactName,
      billingContactEmail: recordPayload.billingContactEmail,
      billingContactPhone: recordPayload.billingContactPhone,
      billingAddress: recordPayload.billingAddress,
      deliveryAddress: recordPayload.deliveryAddress,
      packageTitle: recordPayload.packageTitle,
      pax: recordPayload.pax,
      eventDate: recordPayload.eventDate || "",
      eventTime: recordPayload.eventTime || "",
      menuSelections: recordPayload.menuSelections,
      presentationTitle: recordPayload.presentationTitle,
      addOnsSummary: recordPayload.addOnsSummary,
      promoCode: recordPayload.promoCode,
      discountAmount: recordPayload.discountAmount,
      subtotal: recordPayload.subtotal,
      deliveryFee: recordPayload.deliveryFee,
      serviceCharge: recordPayload.serviceCharge,
      gstAmount: recordPayload.gstAmount,
      grandTotal: recordPayload.grandTotal,
      paymentMethod: normalizedPaymentMethod,
      paidDate: paidDateStr || undefined,
      surchargesSummary: recordPayload.surchargesSummary,
    };

    const { quotationBuffer, invoiceBuffer, receiptBuffer } =
      await renderCateringPdfsToBuffers(pdfData);

    const [quotationFile, invoiceFile, receiptFile] = await Promise.all([
      uploadPdfToWixMedia({
        pdfBuffer: quotationBuffer,
        fileName: `QUO-CAT-${orderId}.pdf`,
      }),
      uploadPdfToWixMedia({
        pdfBuffer: invoiceBuffer,
        fileName: `INV-CAT-${orderId}.pdf`,
      }),
      uploadPdfToWixMedia({
        pdfBuffer: receiptBuffer,
        fileName: `REC-CAT-${orderId}.pdf`,
      }),
    ]);

    const updated = await wixAdminClient.items.update(targetCollection, {
      ...recordPayload,
      _id: insertedId,
      quotationUrl: quotationFile.fileUrl,
      invoiceUrl: invoiceFile.fileUrl,
      receiptUrl: receiptFile.fileUrl,
    });

    return NextResponse.json({
      saved: true,
      order: updated,
      quotationUrl: quotationFile.fileUrl,
      invoiceUrl: invoiceFile.fileUrl,
      receiptUrl: receiptFile.fileUrl,
    });
  } catch (err: any) {
    console.error("POST /api/orders error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to record order" },
      { status: 500 }
    );
  }
}