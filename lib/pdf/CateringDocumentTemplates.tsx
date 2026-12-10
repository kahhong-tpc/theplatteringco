// lib/pdf/CateringDocumentTemplates.tsx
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

    // EMVCo Tag 59 max length is 25 characters ("THE PLATTERING CO PTE LTD")
    const safeCompany = (params.companyName || "CATERING")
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
// Register Jost font family so @react-pdf/renderer resolves "Jost" & "Jost-Bold" cleanly
import fs from "fs";
import path from "path";

const regularFontPath = path.join(process.cwd(), "public/fonts/Jost-Regular.ttf");
const boldFontPath = path.join(process.cwd(), "public/fonts/Jost-Bold.ttf");

const hasLocalJost =
  fs.existsSync(regularFontPath) && fs.existsSync(boldFontPath);

if (hasLocalJost) {
  Font.register({
    family: "Jost",
    fonts: [
      {
        src: regularFontPath,
        fontWeight: 400,
      },
      {
        src: boldFontPath,
        fontWeight: 700,
      },
    ],
  });
}

const PDF_FONT_FAMILY = hasLocalJost ? "Jost" : "Helvetica";

export const COMPANY_INFO = {
  name: "THE PLATTERING CO PTE. LTD.",
  uen: "UEN: 201800531N",
  gstRegNo: "GST Reg No: 201800531N",
  address: "3015 BEDOK NORTH STREET 5 #04-03 SHIMEI EAST KITCHEN SINGAPORE 486350",
  phone: "+65 8339 9941",
  email: "hello@theplatteringco.com",
  // Bank & PayNow details shown on Tax Invoice
  bankName: "OCBC Bank",
  bankAccountName: "The Plattering Co Pte. Ltd.",
  bankAccountNumber: "687-577304-001",
  paynowUen: "201800531N",
  // Optional: public HTTPS PNG/JPG URL of your PayNow QR code (or leave empty to render UEN box)
  paynowQrUrl: process.env.NEXT_PUBLIC_PAYNOW_QR_URL || "",
};

export type CateringDocType = "QUOTATION" | "INVOICE" | "RECEIPT";

export interface CateringMenuGroup {
  category: string;
  items: string[];
}

export interface CateringAddOnLine {
  name: string;
  quantity: number;
  price: number;
}

export interface CateringCmsOrderData {
  _id: string;
  _createdDate?: string;
  orderNumber: string;
  checkoutId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  billingContactName?: string;
  billingContactEmail?: string;
  billingContactPhone?: string;
  billingAddress: string;
  deliveryAddress: string;
  packageTitle: string;
  pax: number;
  eventDate: string;
  eventTime: string;
  menuSelections: CateringMenuGroup[];
  presentationTitle: string;
  addOnsSummary: CateringAddOnLine[];
  subtotal: number;
  deliveryFee: number;
  serviceCharge: number;
  gstAmount: number;
  grandTotal: number;
  paymentMethod?: string;
  paidDate?: string;
  contact2Name?: string;
  contact2Phone?: string;
  deliveryNotes?: string;
  surchargesSummary?: Array<{
    label?: string;
    name?: string;
    amount?: number;
    price?: number;
  }>;
  promoCode?: string;
  discountAmount?: number;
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
    gap: 12,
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
    backgroundColor: "transparent",
    borderWidth: 0,
    borderColor: "transparent",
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
  colItem: { flex: 4.15, paddingRight: 8 },
  colQty: { flex: 0.9, textAlign: "center" },
  colPrice: { flex: 1.15, textAlign: "right" },
  colTotal: { flex: 1.25, textAlign: "right" },
  nestedCourseGroup: {
    marginTop: 4,
    paddingLeft: 4,
  },
  courseTitle: {
    fontSize: 8.5,
    fontWeight: 700,
    color: "#262626",
    marginTop: 3,
    marginBottom: 1,
  },
  dishText: {
    fontSize: 8.5,
    color: "#404040",
    paddingLeft: 6,
    lineHeight: 1.35,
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

/**
 * Splits normalized add-on strings such as:
 * "Free Flow Bar: Classic Bar (20 pax, 2 hrs | Wines: Merlot, Sauvignon Blanc)"
 * into a main title + clean sub-lines for the table description column.
 */
function parseAddOnDisplay(rawName: string): {
  title: string;
  subItems: string[];
} {
  const trimmed = (rawName || "").trim();
  const parenMatch = trimmed.match(/^([^(]+)\((.+)\)$/);

  if (!parenMatch) {
    return { title: trimmed, subItems: [] };
  }

  const title = parenMatch[1].trim();
  const inner = parenMatch[2].trim();
  const subItems = inner
    .split(/\s*(?:\||•)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);

  return { title, subItems };
}

const DOC_CONFIG: Record<
  CateringDocType,
  { title: string; prefix: string; refLabel: string; footerText: string }
> = {
  QUOTATION: {
    title: "Quotation",
    prefix: "QUO",
    refLabel: "Quotation No",
    footerText:
      "This quotation is valid for 14 days from the issue date. Please sign and return to confirm your booking.",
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
      "Thank you for your payment! This is a computer-generated official receipt.",
  },
};

function parseEventTimeMinutes(rawTime?: string): number | null {
  if (!rawTime) return null;
  const cleaned = rawTime.trim();

  // Matches "10:00", "14:30", "10:00 AM", "2:30 pm", etc.
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();

  if (meridiem === "PM" && hours < 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;

  return hours * 60 + minutes;
}

function format12HourTime(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, "0")} ${period}`;
}

function getCollectionTime(eventTime?: string, durationHours = 2.5): string {
  const startMins = parseEventTimeMinutes(eventTime);
  if (startMins === null) return "-";
  return format12HourTime(startMins + Math.round(durationHours * 60));
}

function getDiningTime(eventTime?: string): string {
  const startMins = parseEventTimeMinutes(eventTime);
  if (startMins === null) return eventTime || "-";
  return format12HourTime(startMins);
}

/* ============================================================================
- BOTTOM-LEFT CORNER BOX (DIFFERS BY DOCUMENT TYPE)
- ========================================================================== */
function DocumentCornerBox({
  docType,
  data,
  paynowDataUrl,
}: {
  docType: CateringDocType;
  data: CateringCmsOrderData;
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
            <Text style={styles.mutedText}>
              Entity: {COMPANY_INFO.name}
            </Text>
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
        {data.paymentMethod || "Credit Card / PayNow"}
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

/* ============================================================================
- SHARED CATERING DOCUMENT TEMPLATE (QUOTATION / INVOICE / RECEIPT)
- ========================================================================== */
export function CateringDocumentPdf({
  docType,
  data,
  paynowDataUrl,
}: {
  docType: CateringDocType;
  data: CateringCmsOrderData;
  paynowDataUrl?: string;
}) {
  const config = DOC_CONFIG[docType];
  const addOnsTotal = data.addOnsSummary.reduce(
    (sum, a) => sum + Number(a.price || 0),
    0
  );
  const packageAndPresentationTotal = Math.max(
    0,
    Number((data.subtotal - addOnsTotal).toFixed(2))
  );
  const packageUnitPrice =
    data.pax > 0 ? packageAndPresentationTotal / data.pax : 0;

  const totalSurcharges = Array.isArray(data.surchargesSummary)
    ? data.surchargesSummary.reduce(
        (sum, surcharge) => sum + Number(surcharge?.amount ?? 0),
        0
      )
    : 0;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Company & Document Header */}
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.companyName}>{COMPANY_INFO.name}</Text>
            <Text style={styles.mutedText}>EST . 2018 SINGAPORE</Text>
          </View>
          <View>
            <Text style={styles.docTitle}>{config.title}</Text>
            <Text style={styles.docMeta}>
              {config.refLabel}: {config.prefix}-{data.orderNumber}
            </Text>
          </View>
        </View>

        {/* Row 1: Bill To, Deliver / Setup Venue & Event Summary */}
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
            <Text style={styles.sectionLabel}>Deliver / Setup Venue</Text>
            <Text style={styles.boldText}>{data.customerName || "-"}</Text>
            <Text style={styles.mutedText}>{data.deliveryAddress || "-"}</Text>
            <Text style={styles.mutedText}>
              Site Tel 1: {data.customerPhone || "-"}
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

          <View style={styles.regularBox}>
            <Text style={styles.sectionLabel}>Event Summary</Text>
            <Text style={styles.mutedText}>Guests: {data.pax} pax</Text>
            {data.presentationTitle ? (
              <Text style={styles.mutedText}>
                Style: {data.presentationTitle}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Row 2: Delivery Date, Dining Time & Collection Time */}
        <View style={styles.scheduleGrid}>
          <View style={styles.infoBox}>
            <Text style={styles.sectionLabel}>Delivery Date</Text>
            <Text style={styles.boldText}>{data.eventDate || "-"}</Text>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.sectionLabel}>Dining Time</Text>
            <Text style={styles.boldText}>
              {getDiningTime(data.eventTime)}
            </Text>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.sectionLabel}>Collection Time</Text>
            <Text style={styles.boldText}>
              {getCollectionTime(data.eventTime, 2.5)}
            </Text>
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

        {/* No. 1: Catering Package + Nested Menu Courses */}
        <View style={styles.tableRow}>
          <Text style={styles.colNo}>1</Text>
          <View style={styles.colItem}>
            <Text style={styles.boldText}>
              {data.packageTitle || "Catering Package"}
            </Text>
            {data.presentationTitle ? (
              <Text style={styles.mutedText}>
                Presentation: {data.presentationTitle}
              </Text>
            ) : null}

            {data.menuSelections.length > 0 && (
              <View style={styles.nestedCourseGroup}>
                {data.menuSelections.map((group, idx) => (
                  <View key={idx}>
                    {group.category ? (
                      <Text style={styles.courseTitle}>{group.category}</Text>
                    ) : null}
                    {group.items.map((dish, i) => (
                      <Text key={i} style={styles.dishText}>
                        - {dish}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            )}
          </View>
          <Text style={styles.colQty}>{data.pax} pax</Text>
          <Text style={styles.colPrice}>{formatAmount(packageUnitPrice)}</Text>
          <Text style={styles.colTotal}>
            {formatAmount(packageAndPresentationTotal)}
          </Text>
        </View>

        {/* No. 2, 3, ...: Sequential Add-Ons + Chosen Sub-Items */}
        {data.addOnsSummary.map((addon, idx) => {
          const qty = Math.max(1, Number(addon.quantity || 1));
          const lineAmount = Number(addon.price || 0);
          const unitPrice = lineAmount / qty;
          const { title, subItems } = parseAddOnDisplay(addon.name);

          return (
            <View key={idx} style={styles.tableRow}>
              <Text style={styles.colNo}>{idx + 2}</Text>
              <View style={styles.colItem}>
                <Text style={styles.boldText}>{title}</Text>
                {subItems.map((sub, subIdx) => (
                  <Text key={subIdx} style={styles.dishText}>
                    - {sub}
                  </Text>
                ))}
              </View>
              <Text style={styles.colQty}>{qty}</Text>
              <Text style={styles.colPrice}>{formatAmount(unitPrice)}</Text>
              <Text style={styles.colTotal}>{formatAmount(lineAmount)}</Text>
            </View>
          );
        })}

        {/* Bottom Split: Corner Box (Left) + Totals (Right) */}
        
        <View style={styles.bottomSplitRow}>
          <DocumentCornerBox docType={docType} data={data} paynowDataUrl={paynowDataUrl}/>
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
            {totalSurcharges > 0 && (
              <View style={styles.totalRow}>
                <Text>Surcharges</Text>
                <Text>{formatAmount(totalSurcharges)}</Text>
              </View>
            )}
            <View style={styles.totalRow}>
              <Text>Delivery & Teardown Fee</Text>
              <Text>{formatAmount(data.deliveryFee - totalSurcharges)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text>Service Charge (10%)</Text>
              <Text>{formatAmount(data.serviceCharge)}</Text>
            </View>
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
- RENDER ALL THREE CATERING PDFS TO BUFFERS
- ========================================================================== */
export async function renderCateringPdfsToBuffers(
  data: CateringCmsOrderData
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
    renderToBuffer(<CateringDocumentPdf docType="QUOTATION" data={data} />),
    renderToBuffer(
      <CateringDocumentPdf
        docType="INVOICE"
        data={data}
        paynowDataUrl={paynowDataUrl}
      />
    ),
    renderToBuffer(<CateringDocumentPdf docType="RECEIPT" data={data} />),
  ]);

  return { quotationBuffer, invoiceBuffer, receiptBuffer };
}