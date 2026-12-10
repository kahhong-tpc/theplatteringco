// lib/pdf/DeliveryDocumentTemplates.tsx
import {
  Document,
  Page,
  Text,
  View,
  Image,
  Font,
  StyleSheet,
  renderToBuffer,
} from "@react-pdf/renderer";
import PaynowQR from "@chewhx/paynowqr";
import QRCode from "qrcode";
import fs from "fs";
import path from "path";
import { COMPANY_INFO } from "@/lib/pdf/CateringDocumentTemplates";

const regularFontPath = path.join(process.cwd(), "public/fonts/Jost-Regular.ttf");
const boldFontPath = path.join(process.cwd(), "public/fonts/Jost-Bold.ttf");

const hasLocalJost =
  fs.existsSync(regularFontPath) && fs.existsSync(boldFontPath);

if (hasLocalJost) {
  Font.register({
    family: "Jost",
    fonts: [
      { src: regularFontPath, fontWeight: 400 },
      { src: boldFontPath, fontWeight: 700 },
    ],
  });
}

const PDF_FONT_FAMILY = hasLocalJost ? "Jost" : "Helvetica";

export type DeliveryDocType = "QUOTATION" | "INVOICE" | "RECEIPT";

export interface DeliveryOrderLineItem {
  name: string;
  variantTitle?: string;
  choices?: Record<string, string>;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface DeliveryCmsOrderData {
  _id: string;
  _createdDate?: string;
  orderNumber: string;
  checkoutId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  contact2Name?: string;
  contact2Phone?: string;
  deliveryNotes?: string;
  billingContactName?: string;
  billingContactEmail?: string;
  billingContactPhone?: string;
  billingAddress: string;
  deliveryAddress: string;
  deliveryDate: string;
  timeSlot: string;
  items: DeliveryOrderLineItem[];
  subtotal: number;
  deliveryFee: number;
  serviceCharge: number;
  gstAmount: number;
  grandTotal: number;
  paymentMethod?: string;
  paidDate?: string;
  promoCode?: string;
  discountAmount?: number;
}

async function generateDynamicPaynowDataUrl(params: {
  uen: string;
  amount: number;
  refNumber: string;
  companyName: string;
}): Promise<string> {
  try {
    const expiryDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const expiry = [
      expiryDate.getFullYear(),
      String(expiryDate.getMonth() + 1).padStart(2, "0"),
      String(expiryDate.getDate()).padStart(2, "0"),
    ].join("");

    // EMVCo Tag 59 max length is 25 characters
    const safeCompany = (params.companyName || "THE PLATTERING CO")
      .replace(/[^a-zA-Z0-9 &-]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 25);

    // PayNow Tag 62-01 reference max length is 25 alphanumeric characters
    const safeRef = (params.refNumber || "INVOICE")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 25);

    const qr = new PaynowQR({
      uen: params.uen.trim(),
      amount: Number(params.amount.toFixed(2)),
      editable: false,
      expiry,
      refNumber: safeRef,
      company: safeCompany,
    });

    return await QRCode.toDataURL(qr.output(), {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#000000", light: "#FFFFFF" },
    });
  } catch (err) {
    console.error("Dynamic PayNow QR generation error:", err);
    return "";
  }
}

const styles = StyleSheet.create({
  page: {
    padding: 36,
    fontSize: 10,
    fontFamily: PDF_FONT_FAMILY,
    color: "#171717",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1.5,
    borderBottomColor: "#171717",
    paddingBottom: 14,
    marginBottom: 14,
  },
  companyName: {
    fontSize: 14,
    fontWeight: 700,
    marginBottom: 3,
  },
  mutedText: {
    fontSize: 9,
    color: "#525252",
    lineHeight: 1.4,
  },
  docTitle: {
    fontSize: 17,
    fontWeight: 700,
    textAlign: "right",
    textTransform: "uppercase",
  },
  docMeta: {
    fontSize: 9,
    textAlign: "right",
    color: "#404040",
    marginTop: 2,
  },
  infoGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 14,
    marginBottom: 12,
  },
  scheduleGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 14,
  },
  infoBox: {
    flex: 1,
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 4,
    padding: 8,
  },
  regularBox: {
    flex: 1,
  },
  sectionLabel: {
    fontSize: 8,
    fontWeight: 700,
    textTransform: "uppercase",
    color: "#737373",
    marginBottom: 3,
  },
  boldText: {
    fontWeight: 700,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#171717",
    color: "#FFFFFF",
    paddingVertical: 7,
    paddingHorizontal: 8,
    fontSize: 9,
    fontWeight: 700,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#E5E5E5",
    paddingVertical: 7,
    paddingHorizontal: 8,
    alignItems: "flex-start",
  },
  colNo: { flex: 0.55, textAlign: "left" },
  colItem: { flex: 4.25, paddingRight: 8 },
  colQty: { flex: 0.8, textAlign: "center" },
  colPrice: { flex: 1.15, textAlign: "right" },
  colTotal: { flex: 1.25, textAlign: "right" },
  subOptionText: {
    fontSize: 8.5,
    color: "#404040",
    paddingLeft: 6,
    lineHeight: 1.35,
    marginTop: 1,
  },
  bottomSplitRow: {
    marginTop: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 18,
  },
  cornerBox: {
    flex: 1.15,
    borderWidth: 1,
    borderColor: "#D4D4D4",
    backgroundColor: "#FAFAFA",
    borderRadius: 4,
    padding: 10,
    minHeight: 118,
  },
  totalsContainer: {
    flex: 0.95,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3.5,
    fontSize: 9.5,
  },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1.5,
    borderTopColor: "#171717",
    marginTop: 4,
    paddingTop: 6,
    fontSize: 11,
    fontWeight: 700,
  },
  signatureLine: {
    borderBottomWidth: 1,
    borderBottomColor: "#737373",
    height: 34,
    marginBottom: 4,
  },
  fieldLineRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginTop: 8,
  },
  fieldLabel: {
    fontSize: 8.5,
    color: "#525252",
    width: 44,
  },
  fieldUnderline: {
    flex: 1,
    borderBottomWidth: 1,
    borderBottomColor: "#A3A3A3",
    height: 11,
  },
  invoicePayRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  qrImage: {
    width: 68,
    height: 68,
    borderWidth: 1,
    borderColor: "#E5E5E5",
  },
  qrPlaceholder: {
    width: 68,
    height: 68,
    borderWidth: 1,
    borderColor: "#A3A3A3",
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    padding: 4,
  },
  paidBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#DCFCE7",
    borderWidth: 1,
    borderColor: "#16A34A",
    borderRadius: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginBottom: 6,
  },
  paidBadgeText: {
    fontSize: 8.5,
    fontWeight: 700,
    color: "#15803D",
  },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 36,
    right: 36,
    borderTopWidth: 1,
    borderTopColor: "#E5E5E5",
    paddingTop: 7,
    fontSize: 8.5,
    color: "#737373",
    textAlign: "center",
  },
});

function formatAmount(val: number): string {
  return Number(val || 0).toFixed(2);
}

function formatGrandTotalCurrency(val: number): string {
  return `S$${Number(val || 0).toFixed(2)}`;
}

const DOC_CONFIG: Record<
  DeliveryDocType,
  { title: string; prefix: string; refLabel: string; footerText: string }
> = {
  QUOTATION: {
    title: "Quotation",
    prefix: "QUO",
    refLabel: "Quotation No",
    footerText:
      "This quotation is valid for 14 days from the issue date. Please sign and return to confirm your delivery order.",
  },
  INVOICE: {
    title: "Tax Invoice",
    prefix: "INV",
    refLabel: "Invoice No",
    footerText:
      "Please quote the Invoice Number when making payment via Bank Transfer or PayNow.",
  },
  RECEIPT: {
    title: "Sales Receipt",
    prefix: "REC",
    refLabel: "Receipt No",
    footerText:
      "Thank you for your order! This is a computer-generated official receipt.",
  },
};

function DocumentCornerBox({
  docType,
  data,
  paynowDataUrl,
}: {
  docType: DeliveryDocType;
  data: DeliveryCmsOrderData;
  paynowDataUrl?: string;
}) {
  if (docType === "QUOTATION") {
    return (
      <View style={styles.cornerBox}>
        <Text style={styles.sectionLabel}>Customer Acceptance</Text>
        <View style={styles.signatureLine} />
        <Text style={styles.mutedText}>Authorised Signature & Company Stamp</Text>
        <View style={styles.fieldLineRow}>
          <Text style={styles.fieldLabel}>Name:</Text>
          <View style={styles.fieldUnderline} />
        </View>
        <View style={styles.fieldLineRow}>
          <Text style={styles.fieldLabel}>Date:</Text>
          <View style={styles.fieldUnderline} />
        </View>
      </View>
    );
  }

  if (docType === "INVOICE") {
    const qrSource = paynowDataUrl || COMPANY_INFO.paynowQrUrl;
    const hasBankTransferDetails = Boolean(
      COMPANY_INFO.bankName && COMPANY_INFO.bankAccountNumber
    );

    return (
      <View style={styles.cornerBox}>
        <Text style={styles.sectionLabel}>
          {hasBankTransferDetails
            ? "Payment Details (Bank / PayNow)"
            : "Payment Details (PayNow)"}
        </Text>
        <View style={styles.invoicePayRow}>
          <View style={{ flex: 1 }}>
            {hasBankTransferDetails ? (
              <>
                <Text style={styles.boldText}>{COMPANY_INFO.bankName}</Text>
                <Text style={styles.mutedText}>
                  A/C Name: {COMPANY_INFO.bankAccountName}
                </Text>
                <Text style={styles.mutedText}>
                  A/C No: {COMPANY_INFO.bankAccountNumber}
                </Text>
              </>
            ) : null}
            <Text
              style={[
                styles.boldText,
                hasBankTransferDetails ? { marginTop: 3 } : {},
              ]}
            >
              PayNow UEN: {COMPANY_INFO.paynowUen}
            </Text>
            <Text style={styles.mutedText}>Entity: {COMPANY_INFO.name}</Text>
            <Text style={styles.mutedText}>Ref: INV-{data.orderNumber}</Text>
          </View>
          {qrSource ? (
            <Image src={qrSource} style={styles.qrImage} />
          ) : (
            <View style={styles.qrPlaceholder}>
              <Text
                style={{ fontSize: 7.5, fontWeight: 700, textAlign: "center" }}
              >
                PAYNOW QR
              </Text>
              <Text
                style={{
                  fontSize: 6.5,
                  color: "#525252",
                  textAlign: "center",
                  marginTop: 2,
                }}
              >
                UEN {COMPANY_INFO.paynowUen}
              </Text>
            </View>
          )}
        </View>
      </View>
    );
  }

  // RECEIPT
  const displayPaidDate =
    data.paidDate ||
    (data._createdDate
      ? new Date(data._createdDate).toLocaleDateString("en-SG", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : new Date().toLocaleDateString("en-SG"));

  const formattedPaymentMethod =
    data.paymentMethod === "paynow"
      ? "PayNow"
      : data.paymentMethod === "card"
      ? "Credit / Debit Card"
      : data.paymentMethod || "Credit Card / PayNow";

  return (
    <View style={styles.cornerBox}>
      <Text style={styles.sectionLabel}>Payment Received</Text>
      <View style={styles.paidBadge}>
        <Text style={styles.paidBadgeText}>PAID IN FULL</Text>
      </View>
      <Text style={styles.mutedText}>
        <Text style={styles.boldText}>Date Paid: </Text>
        {displayPaidDate}
      </Text>
      <Text style={styles.mutedText}>
        <Text style={styles.boldText}>Payment Method: </Text>
        {formattedPaymentMethod}
      </Text>
      <Text style={styles.mutedText}>
        <Text style={styles.boldText}>Amount Received: </Text>
        {formatGrandTotalCurrency(data.grandTotal)}
      </Text>
      <Text style={styles.mutedText}>
        <Text style={styles.boldText}>Transaction Ref: </Text>
        {data.checkoutId || data.orderNumber}
      </Text>
    </View>
  );
}

export function DeliveryDocumentPdf({
  docType,
  data,
  paynowDataUrl,
}: {
  docType: DeliveryDocType;
  data: DeliveryCmsOrderData;
  paynowDataUrl?: string;
}) {
  const config = DOC_CONFIG[docType];
  const issueDate = data._createdDate
    ? new Date(data._createdDate).toLocaleDateString("en-SG", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : new Date().toLocaleDateString("en-SG", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Company & Document Header */}
        <View style={styles.headerRow}>
          <View style={{ maxWidth: "62%" }}>
            <Text style={styles.companyName}>{COMPANY_INFO.name}</Text>
            <Text style={styles.mutedText}>
              {COMPANY_INFO.uen} • {COMPANY_INFO.gstRegNo}
            </Text>
            <Text style={styles.mutedText}>{COMPANY_INFO.address}</Text>
            <Text style={styles.mutedText}>
              Tel: {COMPANY_INFO.phone} • Email: {COMPANY_INFO.email}
            </Text>
          </View>
          <View>
            <Text style={styles.docTitle}>{config.title}</Text>
            <Text style={styles.docMeta}>
              {config.refLabel}: {config.prefix}-{data.orderNumber}
            </Text>
            <Text style={styles.docMeta}>Date: {issueDate}</Text>
          </View>
        </View>

        {/* Row 1: Bill To & Deliver To */}
        <View style={styles.infoGrid}>
          <View style={styles.regularBox}>
            <Text style={styles.sectionLabel}>Bill To</Text>
            <Text style={styles.boldText}>
              {data.billingContactName || data.customerName || "-"}
            </Text>
            <Text style={styles.mutedText}>
              {data.billingAddress || data.deliveryAddress || "-"}
            </Text>
            <Text style={styles.mutedText}>
              Tel: {data.billingContactPhone || data.customerPhone || "-"}
            </Text>
            <Text style={styles.mutedText}>
              Email: {data.billingContactEmail || data.customerEmail || "-"}
            </Text>
          </View>

          <View style={styles.regularBox}>
            <Text style={styles.sectionLabel}>Deliver To</Text>
            <Text style={styles.boldText}>{data.customerName || "-"}</Text>
            <Text style={styles.mutedText}>{data.deliveryAddress || "-"}</Text>
            <Text style={styles.mutedText}>
              Contact 1 Tel: {data.customerPhone || "-"}
            </Text>
            {data.contact2Name || data.contact2Phone ? (
              <Text style={styles.mutedText}>
                Contact 2:{" "}
                {[data.contact2Name, data.contact2Phone]
                  .filter(Boolean)
                  .join(" • ")}
              </Text>
            ) : null}
            {data.deliveryNotes ? (
              <Text style={[styles.mutedText, { marginTop: 3 }]}>
                Notes: {data.deliveryNotes}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Row 2: Delivery Date & Time Slot */}
        <View style={styles.scheduleGrid}>
          <View style={styles.infoBox}>
            <Text style={styles.sectionLabel}>Delivery Date</Text>
            <Text style={styles.boldText}>{data.deliveryDate || "-"}</Text>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.sectionLabel}>Delivery Time Slot</Text>
            <Text style={styles.boldText}>{data.timeSlot || "-"}</Text>
          </View>
        </View>

        {/* 5-Column Table Header: No | Description | Qty | Price | Amount */}
        <View style={styles.tableHeader}>
          <Text style={styles.colNo}>No</Text>
          <Text style={styles.colItem}>Description</Text>
          <Text style={styles.colQty}>Qty</Text>
          <Text style={styles.colPrice}>Price</Text>
          <Text style={styles.colTotal}>Amount</Text>
        </View>

        {/* Delivery Line Items */}
        {data.items.map((item, idx) => {
          const qty = Math.max(1, Number(item.quantity || 1));
          const lineTotal = Number(item.lineTotal ?? item.unitPrice * qty);
          const unitPrice = Number(item.unitPrice ?? lineTotal / qty);
          const choiceEntries = item.choices
            ? Object.entries(item.choices).filter(([, val]) => Boolean(val))
            : [];

          return (
            <View key={idx} style={styles.tableRow}>
              <Text style={styles.colNo}>{idx + 1}</Text>
              <View style={styles.colItem}>
                <Text style={styles.boldText}>{item.name}</Text>
                {item.variantTitle ? (
                  <Text style={styles.subOptionText}>
                    - Option: {item.variantTitle}
                  </Text>
                ) : null}
                {choiceEntries.map(([key, val]) => (
                  <Text key={key} style={styles.subOptionText}>
                    - {key}: {val}
                  </Text>
                ))}
              </View>
              <Text style={styles.colQty}>{qty}</Text>
              <Text style={styles.colPrice}>{formatAmount(unitPrice)}</Text>
              <Text style={styles.colTotal}>{formatAmount(lineTotal)}</Text>
            </View>
          );
        })}

        {/* Bottom Split: Corner Box (Left) + Totals (Right) */}
        <View style={styles.bottomSplitRow}>
          <DocumentCornerBox
            docType={docType}
            data={data}
            paynowDataUrl={paynowDataUrl}
          />

          <View style={styles.totalsContainer}>
            <View style={styles.totalRow}>
              <Text>Subtotal</Text>
              <Text>{formatAmount(data.subtotal)}</Text>
            </View>
            {/* Discount row (add directly below Subtotal) */}
            {Number(data.discountAmount || 0) > 0 && (
              <View style={styles.totalRow}>
                <Text>
                  {data.promoCode ? `Discount (${data.promoCode})` : "Discount"}
                </Text>
                <Text>
                  -{Number(data.discountAmount).toFixed(2)}
                </Text>
              </View>
            )}
            <View style={styles.totalRow}>
              <Text>Delivery Fee</Text>
              <Text>{formatAmount(data.deliveryFee)}</Text>
            </View>
            {data.serviceCharge > 0 ? (
              <View style={styles.totalRow}>
                <Text>Service Charge (10%)</Text>
                <Text>{formatAmount(data.serviceCharge)}</Text>
              </View>
            ) : null}
            <View style={styles.totalRow}>
              <Text>GST (9%)</Text>
              <Text>{formatAmount(data.gstAmount)}</Text>
            </View>
            <View style={styles.grandTotalRow}>
              <Text>Grand Total (SGD)</Text>
              <Text>{formatGrandTotalCurrency(data.grandTotal)}</Text>
            </View>
          </View>
        </View>

        <Text style={styles.footer}>{config.footerText}</Text>
      </Page>
    </Document>
  );
}

/* ============================================================================
- RENDER ALL THREE DELIVERY PDFS TO BUFFERS
- ========================================================================== */
export async function renderDeliveryPdfsToBuffers(
  data: DeliveryCmsOrderData
): Promise<{
  quotationBuffer: Buffer;
  invoiceBuffer: Buffer;
  receiptBuffer: Buffer;
}> {
  const paynowDataUrl = await generateDynamicPaynowDataUrl({
    uen: COMPANY_INFO.paynowUen,
    amount: data.grandTotal,
    refNumber: `INV-${data.orderNumber}`,
    companyName: COMPANY_INFO.name,
  });

  const [quotationBuffer, invoiceBuffer, receiptBuffer] = await Promise.all([
    renderToBuffer(<DeliveryDocumentPdf docType="QUOTATION" data={data} />),
    renderToBuffer(
      <DeliveryDocumentPdf
        docType="INVOICE"
        data={data}
        paynowDataUrl={paynowDataUrl}
      />
    ),
    renderToBuffer(<DeliveryDocumentPdf docType="RECEIPT" data={data} />),
  ]);

  return { quotationBuffer, invoiceBuffer, receiptBuffer };
}