// app/api/orders/catering-pdf/route.ts
import { NextRequest, NextResponse } from "next/server";
import { wixAdminClient } from "@/lib/wixAdmin";
import {
  renderCateringPdfsToBuffers,
  type CateringCmsOrderData,
} from "@/lib/pdf/CateringDocumentTemplates";
import { uploadPdfToWixMedia } from "@/lib/wixMediaUpload";

export const runtime = "nodejs";

const COLLECTION_ID = "CateringOrders";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const lookupId = String(body.orderId || body.checkoutId || "").trim();

    if (!lookupId) {
      return NextResponse.json(
        { error: "Provide orderId (CMS _id, title, checkoutId, or 'latest')" },
        { status: 400 }
      );
    }

    const queryRes = await wixAdminClient.items
      .query(COLLECTION_ID)
      .descending("_createdDate")
      .limit(1000)
      .find();

    const allItems = queryRes.items || [];
    let cmsItem: any = null;

    if (lookupId.toLowerCase() === "latest") {
      cmsItem = allItems[0] || null;
    } else {
      const target = lookupId.toLowerCase();
      cmsItem =
        allItems.find((item: any) => {
          const d = item.data || item;
          return [item._id, d._id, d.title, d.checkoutId, d.orderId]
            .filter(Boolean)
            .some((val) => String(val).trim().toLowerCase() === target);
        }) || null;
    }

    if (!cmsItem) {
      return NextResponse.json(
        {
          error: `Catering order '${lookupId}' not found in collection '${COLLECTION_ID}'`,
        },
        { status: 404 }
      );
    }

    const raw = cmsItem.data || cmsItem;
    const fullOrderId = String(
      raw.title || raw.checkoutId || cmsItem._id
    ).trim();

    const orderData: CateringCmsOrderData = {
        _id: cmsItem._id,
        _createdDate: cmsItem._createdDate,
        orderNumber: fullOrderId,
        checkoutId: String(raw.checkoutId || ""),
        customerName: String(raw.customerName || ""),
        customerEmail: String(raw.customerEmail || ""),
        customerPhone: String(raw.customerPhone || ""),
        packageTitle: String(raw.packageTitle || ""),
        pax: Number(raw.pax || 0),
        eventDate: raw.eventDate ? String(raw.eventDate).slice(0, 10) : "",
        eventTime: raw.eventTime ? String(raw.eventTime).slice(0, 5) : "",
        deliveryAddress: String(raw.deliveryAddress || ""),
        billingAddress: String(raw.billingAddress || raw.deliveryAddress || ""),
        menuSelections: Array.isArray(raw.menuSelections)
            ? raw.menuSelections
            : [],
        presentationTitle: String(raw.presentationTitle || ""),
        addOnsSummary: Array.isArray(raw.addOnsSummary)
            ? raw.addOnsSummary
            : [],
        subtotal: Number(raw.subtotal || 0),
        deliveryFee: Number(raw.deliveryFee || 0),
        serviceCharge: Number(raw.serviceCharge || 0),
        gstAmount: Number(raw.gstAmount || 0),
        grandTotal: Number(raw.grandTotal || 0),
        paymentMethod: raw.paymentMethod
            ? String(raw.paymentMethod)
            : "Credit Card / PayNow",
        paidDate: raw.paidDate ? String(raw.paidDate) : undefined,
    };

    const { quotationBuffer, invoiceBuffer, receiptBuffer } =
      await renderCateringPdfsToBuffers(orderData);

    const [quotationFile, invoiceFile, receiptFile] = await Promise.all([
      uploadPdfToWixMedia({
        pdfBuffer: quotationBuffer,
        fileName: `QUO-CAT-${fullOrderId}.pdf`,
      }),
      uploadPdfToWixMedia({
        pdfBuffer: invoiceBuffer,
        fileName: `INV-CAT-${fullOrderId}.pdf`,
      }),
      uploadPdfToWixMedia({
        pdfBuffer: receiptBuffer,
        fileName: `REC-CAT-${fullOrderId}.pdf`,
      }),
    ]);

    await wixAdminClient.items.update(COLLECTION_ID, {
      ...raw,
      _id: cmsItem._id,
      quotationUrl: quotationFile.fileUrl,
      invoiceUrl: invoiceFile.fileUrl,
      receiptUrl: receiptFile.fileUrl,
    });

    return NextResponse.json({
      success: true,
      cmsId: cmsItem._id,
      orderId: fullOrderId,
      quotationUrl: quotationFile.fileUrl,
      invoiceUrl: invoiceFile.fileUrl,
      receiptUrl: receiptFile.fileUrl,
    });
  } catch (err: any) {
    console.error("Catering PDF generation error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to generate catering PDFs" },
      { status: 500 }
    );
  }
}