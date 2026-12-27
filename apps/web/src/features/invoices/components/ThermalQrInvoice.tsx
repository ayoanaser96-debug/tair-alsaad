import { QRCodeSVG } from "qrcode.react";
import type { PrintableInvoiceShipment } from "../api";

interface ThermalQrInvoiceProps {
  shipment: PrintableInvoiceShipment;
  showQr?: boolean;
  origin?: string;
}

function getTrackingFontSizePt(trackingCode: string): number {
  const len = trackingCode.trim().length;
  if (len <= 10) return 14;
  if (len <= 14) return 11.5;
  if (len <= 18) return 9.5;
  if (len <= 22) return 8.2;
  return 7.4;
}

function MonochromeBirdEmblem() {
  return (
    <svg
      viewBox="0 0 64 64"
      className="h-[11mm] w-[11mm] shrink-0"
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="29" fill="none" stroke="#111111" strokeWidth="3.5" />
      <path
        d="M17 37 C23 23, 36 17, 48 19 C41 25, 39 30, 39 34 C33 34, 25 36, 17 37 Z"
        fill="#111111"
      />
      <path
        d="M20 43 C29 41, 38 38, 49 34 C44 43, 33 48, 20 43 Z"
        fill="#111111"
      />
    </svg>
  );
}

/**
 * Template 1: Monochrome Thermal Sticker Label (100mm × 100mm)
 * Matches reference `فاتورة2.jpeg`:
 * - Clean black & white, NO linear barcode
 * - Two signed QR codes (Customer rating top-left, Merchant details bottom-left), optional via `showQr`
 * - Strictly single-line LTR tracking number (never wraps)
 * - Real merchant name from DB, full customer name, Arabic governorate & area
 */
export function ThermalQrInvoice({ shipment, showQr = true, origin }: ThermalQrInvoiceProps) {
  const baseOrigin =
    origin || (typeof window !== "undefined" ? window.location.origin : "https://tayeralsaad.vercel.app");

  // Signed token URLs only — zero raw phone number or sensitive price embedded in QR payload
  const customerRateUrl = `${baseOrigin}/rate/${encodeURIComponent(shipment.ratingToken)}`;
  const merchantDetailUrl = `${baseOrigin}/s/merchant/${encodeURIComponent(shipment.merchantToken)}`;

  const trackingCode = shipment.trackingCode || "—";
  const trackingFontPt = getTrackingFontSizePt(trackingCode);
  const merchantName = shipment.merchantName?.trim() || "—";
  const customerName = shipment.customerName?.trim() || "—";
  const customerCity = shipment.customerCityAr?.trim() || "—";
  const customerArea = shipment.customerArea?.trim() || "—";
  const notes = shipment.notes?.trim() || "—";

  return (
    <article
      dir="rtl"
      className="thermal-qr-sheet relative flex flex-col justify-between bg-white text-black select-none"
      style={{
        width: "100mm",
        height: "100mm",
        padding: "3.5mm 4mm 2.8mm 4mm",
        boxSizing: "border-box",
        fontFamily: "'IBM Plex Sans Arabic', 'Cairo', 'Tajawal', sans-serif",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
        overflow: "hidden",
      }}
    >
      {/* TOP HEADER ROW */}
      <div className="grid grid-cols-12 items-start gap-[2mm]">
        {/* Top-Right (RTL Start): Brand + Single-line LTR Tracking No */}
        <div className="col-span-7 flex flex-col items-start">
          <div className="flex w-full items-center gap-[2mm]">
            <MonochromeBirdEmblem />
            <div className="leading-tight">
              <div className="text-[12.5pt] font-extrabold tracking-tight text-black">شركة طير السعد</div>
              <div className="text-[8.5pt] font-medium text-neutral-700">نقل أسرع</div>
            </div>
          </div>

          <div
            className="mt-[2.2mm] flex w-full items-baseline justify-start overflow-hidden"
            style={{
              direction: "ltr",
              unicodeBidi: "isolate",
              whiteSpace: "nowrap",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <span
              className="font-bold text-black"
              style={{
                fontSize: `${trackingFontPt}pt`,
                lineHeight: 1.15,
                letterSpacing: "-0.02em",
                whiteSpace: "nowrap",
              }}
            >
              No {trackingCode}
            </span>
          </div>
        </div>

        {/* Top-Left (RTL End): Customer Rating Instructions + QR */}
        <div className="col-span-5 flex items-start justify-end gap-[1.8mm]">
          <div className="text-right leading-[1.3]">
            <div className="text-[9.5pt] font-extrabold text-black">للزبون</div>
            <div className="text-[7.2pt] font-bold text-black">قيم المندوب:</div>
            <div className="mt-[0.5mm] text-[6.4pt] text-neutral-800">• قم بفتح كاميرا الهاتف</div>
            <div className="text-[6.4pt] text-neutral-800">• قم بمسح QR</div>
            <div className="text-[6.4pt] text-neutral-800">• يرجى ادخال التقييم</div>
          </div>
          {showQr ? (
            <div className="shrink-0 rounded-[1.5mm] border border-neutral-300 bg-white p-[1mm]">
              <QRCodeSVG value={customerRateUrl} size={62} level="M" fgColor="#000000" bgColor="#FFFFFF" />
            </div>
          ) : null}
        </div>
      </div>

      {/* MIDDLE SECTION: Right = Policies & Notes | Left = Shipping Info */}
      <div className="mt-[2.5mm] grid flex-1 grid-cols-12 items-start gap-[3mm]">
        {/* Right Column (RTL Start): Policy Bullets + Dashed Divider + Notes */}
        <div className="col-span-6 flex h-full flex-col justify-between pt-[1mm]">
          <ul className="space-y-[1.8mm] text-[7.3pt] font-medium leading-[1.35] text-neutral-900">
            <li className="flex items-start gap-[1.4mm]">
              <span className="mt-[1.1mm] inline-block h-[1.3mm] w-[1.3mm] shrink-0 bg-black" />
              <span>المبلغ شامل التوصيل</span>
            </li>
            <li className="flex items-start gap-[1.4mm]">
              <span className="mt-[1.1mm] inline-block h-[1.3mm] w-[1.3mm] shrink-0 bg-black" />
              <span>الشركة غير مسؤولة عن اعطاء اجور اضافية لمندوب التوصيل</span>
            </li>
            <li className="flex items-start gap-[1.4mm]">
              <span className="mt-[1.1mm] inline-block h-[1.3mm] w-[1.3mm] shrink-0 bg-black" />
              <span>الشركة طرف ناقل فقط وغير مسؤولة عن محتويات او جودته</span>
            </li>
          </ul>

          <div className="mt-[2.5mm] border-t-[1.2px] border-dashed border-neutral-400 pt-[1.8mm]">
            <div className="text-[7.8pt] font-bold text-black">
              الملاحظات: <span className="font-normal text-neutral-900">{notes}</span>
            </div>
          </div>
        </div>

        {/* Left Column (RTL End): Dark Pill + Dotted Info Rows */}
        <div className="col-span-6 flex flex-col">
          <div className="mb-[1.8mm] flex justify-center">
            <span
              className="inline-block rounded-[2mm] px-[4.5mm] py-[0.8mm] text-[8.5pt] font-bold text-white"
              style={{
                backgroundColor: "#262626",
                WebkitPrintColorAdjust: "exact",
                printColorAdjust: "exact",
              }}
            >
              معلومات الشحن
            </span>
          </div>

          <div className="space-y-[1.2mm] text-[7.8pt] leading-[1.35]">
            <div className="border-b border-dotted border-neutral-400 pb-[1mm]">
              <span className="font-bold text-black">اسم التاجر: </span>
              <span className="font-medium text-neutral-900 break-words">{merchantName}</span>
            </div>
            <div className="border-b border-dotted border-neutral-400 pb-[1mm]">
              <span className="font-bold text-black">اسم الزبون: </span>
              <span className="font-medium text-neutral-900 break-words">{customerName}</span>
            </div>
            <div className="border-b border-dotted border-neutral-400 pb-[1mm]">
              <span className="font-bold text-black">محافظة الزبون: </span>
              <span className="font-medium text-neutral-900">{customerCity}</span>
            </div>
            <div className="border-b border-dotted border-neutral-400 pb-[1mm]">
              <span className="font-bold text-black">منطقة الزبون: </span>
              <span className="font-medium text-neutral-900 break-words">{customerArea}</span>
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM MERCHANT QR SECTION */}
      <div className="mt-[2mm] flex items-center justify-end gap-[3mm]">
        <div className="max-w-[44mm] text-right leading-[1.35]">
          <div className="text-[10pt] font-extrabold text-black">للتاجر</div>
          <div className="mt-[0.5mm] text-[7.3pt] font-medium text-neutral-800">
            قم بمسح كود الـ QR للحصول على معلومات الزبون الكاملة
          </div>
        </div>
        {showQr ? (
          <div className="shrink-0 rounded-[1.8mm] border border-neutral-300 bg-white p-[1.2mm]">
            <QRCodeSVG value={merchantDetailUrl} size={76} level="M" fgColor="#000000" bgColor="#FFFFFF" />
          </div>
        ) : null}
      </div>

      {/* FOOTER */}
      <div className="mt-[2mm] border-t border-neutral-300 pt-[1.2mm] text-center">
        <span
          className="text-[8.5pt] font-extrabold tracking-[0.06em] text-black"
          style={{ direction: "ltr", unicodeBidi: "isolate" }}
        >
          WWW.TAYERALSAAD.COM
        </span>
      </div>
    </article>
  );
}
