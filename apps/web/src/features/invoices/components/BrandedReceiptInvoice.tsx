import type { PrintableInvoiceShipment } from "../api";

interface BrandedReceiptInvoiceProps {
  shipment?: PrintableInvoiceShipment;
  mode: "filled" | "blank";
  paperSize?: "a5" | "a6";
}

function formatDateParts(iso?: string): { dd: string; mm: string; yyyy: string } {
  if (!iso) return { dd: "", mm: "", yyyy: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { dd: "", mm: "", yyyy: "" };
  return {
    dd: String(d.getDate()).padStart(2, "0"),
    mm: String(d.getMonth() + 1).padStart(2, "0"),
    yyyy: String(d.getFullYear()),
  };
}

function formatIqdAmount(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function FlyingBirdLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 96" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="tsGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F4D374" />
          <stop offset="50%" stopColor="#D4A637" />
          <stop offset="100%" stopColor="#B88318" />
        </linearGradient>
      </defs>
      {/* Swooping Gold Ring Arc */}
      <path
        d="M52 16 C75 4, 108 14, 112 42 C115 68, 86 90, 48 86 C68 82, 98 66, 100 42 C102 22, 82 14, 62 19 Z"
        fill="url(#tsGoldGrad)"
      />
      {/* Gold Tail Flame Accent */}
      <path d="M40 60 L10 86 L34 74 L22 86 L50 68 Z" fill="url(#tsGoldGrad)" />
      {/* Navy Bird Body & Wings */}
      <path
        d="M8 14 C24 18, 42 26, 56 36 C64 26, 78 20, 92 24 C98 26, 103 29, 107 31 C100 32, 96 34, 93 38 C90 54, 74 72, 46 80 C55 68, 56 58, 50 53 C38 56, 25 58, 16 55 C26 51, 34 48, 41 44 C28 42, 16 38, 10 32 C22 33, 33 34, 42 35 C28 29, 16 22, 8 14 Z"
        fill="#0B2545"
      />
      {/* Eye highlight */}
      <circle cx="91" cy="29" r="1.8" fill="#FFFFFF" />
    </svg>
  );
}

/**
 * Template 2: Official Navy & Gold Branded Receipt (A5 portrait default, optional A6)
 * Matches reference `فاتورة.jpeg`:
 * - Official deep navy (#0B2545) & gold (#D4AF37) curved wave header & footer + flying bird logo
 * - NO linear barcode and NO QR codes
 * - Supports both `mode="filled"` (from DB shipment) and `mode="blank"` (printable manual pads)
 */
export function BrandedReceiptInvoice({
  shipment,
  mode,
  paperSize = "a5",
}: BrandedReceiptInvoiceProps) {
  const isFilled = mode === "filled" && !!shipment;
  const dateParts = isFilled ? formatDateParts(shipment.createdAt) : { dd: "", mm: "", yyyy: "" };
  const isA6 = paperSize === "a6";

  // Scale cleanly for A6 vs A5 while preserving exact layout proportions
  const dims = isA6
    ? { width: "99mm", height: "142mm", scale: 0.7 }
    : { width: "140mm", height: "202mm", scale: 1 };

  const trackingText = isFilled ? shipment.trackingCode : "";
  const driverCodeText = isFilled ? shipment.driverCode || shipment.driverPhone : "";
  const customerNameText = isFilled ? shipment.customerName : "";
  const customerPhoneText = isFilled ? shipment.customerPhone : "";
  const customerAddressText = isFilled ? shipment.customerFullAddress : "";
  const driverNameText = isFilled ? shipment.driverName : "";
  const amountText = isFilled ? formatIqdAmount(shipment.totalAmountIqd) : "";
  const notesText = isFilled ? shipment.notes : "";
  const isPaid = isFilled ? shipment.isPaid : null;

  return (
    <div
      className="branded-receipt-wrapper"
      style={{
        width: dims.width,
        height: dims.height,
        overflow: "hidden",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
      }}
    >
      <article
        dir="rtl"
        className="relative flex flex-col justify-between overflow-hidden rounded-[14px] border-[2px] border-[#0B2545] bg-white text-[#0B2545] select-none"
        style={{
          width: "140mm",
          height: "202mm",
          transform: isA6 ? `scale(${dims.scale})` : undefined,
          transformOrigin: "top right",
          fontFamily: "'IBM Plex Sans Arabic', 'Cairo', 'Tajawal', sans-serif",
          WebkitPrintColorAdjust: "exact",
          printColorAdjust: "exact",
          boxSizing: "border-box",
        }}
      >
        {/* TOP-LEFT NAVY & GOLD CURVED WAVE ACCENT */}
        <svg
          viewBox="0 0 220 120"
          className="pointer-events-none absolute top-0 left-0 h-[31mm] w-[54mm]"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="topWaveGold" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#C49225" />
              <stop offset="50%" stopColor="#F5D77F" />
              <stop offset="100%" stopColor="#B88318" />
            </linearGradient>
          </defs>
          <path d="M0 0 L155 0 C95 28, 42 62, 0 98 Z" fill="#0B2545" />
          <path d="M135 0 L185 0 C115 36, 52 74, 0 112 L0 94 C44 58, 92 26, 135 0 Z" fill="url(#topWaveGold)" />
          <path d="M172 0 L204 0 C130 42, 62 84, 0 120 L0 110 C56 75, 118 36, 172 0 Z" fill="#0B2545" />
        </svg>

        {/* HEADER SECTION */}
        <header className="relative z-10 px-[6mm] pt-[4.5mm]">
          {/* Flying Bird Logo Top-Right */}
          <div className="absolute top-[3mm] right-[5mm]">
            <FlyingBirdLogo className="h-[24mm] w-[30mm]" />
          </div>

          {/* Centered Brand Titles */}
          <div className="mx-auto flex max-w-[82mm] flex-col items-center text-center">
            <h1 className="text-[20pt] font-extrabold leading-[1.15] text-[#0B2545]">شركة طير السعد</h1>
            <div
              className="mt-[0.5mm] text-[15.5pt] font-extrabold tracking-tight text-[#0B2545]"
              style={{ direction: "ltr", unicodeBidi: "isolate" }}
            >
              Tayr Al-Saad
            </div>
            <div className="mt-[1.5mm] flex w-full items-center justify-center gap-[2.5mm]">
              <span className="h-[1.8px] flex-1 rounded-full bg-gradient-to-l from-[#D4A637] to-[#F3D278]" />
              <span className="whitespace-nowrap text-[10.5pt] font-bold text-[#0B2545]">نقل أسرع .. أمان أكثر</span>
              <span className="h-[1.8px] flex-1 rounded-full bg-gradient-to-r from-[#D4A637] to-[#F3D278]" />
            </div>
          </div>
        </header>

        {/* BODY CONTENT */}
        <div className="relative z-10 flex flex-1 flex-col gap-[3.5mm] px-[5.5mm] pt-[3.5mm] pb-[2mm]">
          {/* 3-BLOCK META ROW: Right = تاريخ الشحن | Center = No : | Left = رقم المندوب */}
          <div className="grid grid-cols-12 items-stretch gap-[2.5mm]">
            {/* Shipping Date (Right) */}
            <div className="col-span-4 overflow-hidden rounded-[8px] border-[1.6px] border-[#0B2545] bg-white">
              <div className="flex items-center justify-center gap-[1.5mm] bg-[#0B2545] px-[2mm] py-[1.2mm] text-[8.5pt] font-bold text-white">
                <svg viewBox="0 0 24 24" className="h-[3.8mm] w-[3.8mm] stroke-current" fill="none" strokeWidth="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span>تاريخ الشحن:</span>
              </div>
              <div
                className="flex h-[8.5mm] items-center justify-center gap-[2mm] px-[2mm] text-[9.5pt] font-bold text-[#0B2545]"
                style={{ direction: "ltr", unicodeBidi: "isolate", fontVariantNumeric: "tabular-nums" }}
              >
                {isFilled ? (
                  <span>
                    {dateParts.dd} / {dateParts.mm} / {dateParts.yyyy}
                  </span>
                ) : (
                  <span className="tracking-[0.2em] text-[#0B2545]/70">&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;</span>
                )}
              </div>
            </div>

            {/* Tracking No (Center) */}
            <div className="col-span-4 flex items-center rounded-[10px] border-[2px] border-[#0B2545] bg-[#0B2545] p-[1.2mm]">
              <div
                className="flex h-full w-full items-center gap-[1.5mm]"
                style={{ direction: "ltr", unicodeBidi: "isolate" }}
              >
                <span className="shrink-0 ps-[1.5mm] text-[10.5pt] font-extrabold text-white">No :</span>
                <div
                  className="flex h-full flex-1 items-center justify-center overflow-hidden rounded-[7px] bg-white px-[1.5mm] font-extrabold text-[#0B2545]"
                  style={{
                    whiteSpace: "nowrap",
                    fontVariantNumeric: "tabular-nums",
                    fontSize: trackingText.length > 14 ? "7.2pt" : trackingText.length > 10 ? "8.5pt" : "9.5pt",
                  }}
                >
                  {trackingText}
                </div>
              </div>
            </div>

            {/* Driver Number (Left) */}
            <div className="col-span-4 overflow-hidden rounded-[8px] border-[1.6px] border-[#0B2545] bg-white">
              <div className="flex items-center justify-center bg-[#0B2545] px-[2mm] py-[1.2mm] text-[8.5pt] font-bold text-white">
                <span>رقم المندوب:</span>
              </div>
              <div
                className="flex h-[8.5mm] items-center justify-center px-[2mm] text-[9pt] font-bold text-[#0B2545]"
                style={{ direction: "ltr", unicodeBidi: "isolate", fontVariantNumeric: "tabular-nums" }}
              >
                {driverCodeText}
              </div>
            </div>
          </div>

          {/* SECTION PILL HEADER FLANKED BY GOLD RULES */}
          <div className="flex items-center justify-center gap-[3mm]">
            <span className="h-[2.2px] flex-1 rounded-full bg-gradient-to-l from-[#D4A637] to-[#F3D278]" />
            <div className="flex items-center gap-[2mm] rounded-full bg-[#0B2545] px-[7mm] py-[1.6mm] text-[11pt] font-extrabold text-white shadow-sm">
              <span>معلومات الشحن</span>
              {/* Gold Parcel Box Icon */}
              <svg viewBox="0 0 24 24" className="h-[5mm] w-[5mm]" aria-hidden="true">
                <path d="M12 2 L21 6.5 L21 17.5 L12 22 L3 17.5 L3 6.5 Z" fill="#E6BE58" stroke="#0B2545" strokeWidth="1" />
                <path d="M12 2 L21 6.5 L12 11 L3 6.5 Z" fill="#F6DF96" />
                <path d="M12 11 L12 22" stroke="#0B2545" strokeWidth="1.2" />
                <path d="M7.5 4.2 L16.5 8.8" stroke="#B88318" strokeWidth="1.4" />
              </svg>
            </div>
            <span className="h-[2.2px] flex-1 rounded-full bg-gradient-to-r from-[#D4A637] to-[#F3D278]" />
          </div>

          {/* 4 STACKED INFO ROWS IN ROUNDED CONTAINER */}
          <div className="space-y-[2.6mm] rounded-[12px] border-[1.8px] border-[#0B2545] bg-white p-[3.2mm]">
            {/* Row 1: Customer Name */}
            <div className="flex items-center gap-[2.5mm]">
              <div className="flex w-[33mm] shrink-0 items-center gap-[2mm]">
                <svg viewBox="0 0 24 24" className="h-[5mm] w-[5mm] shrink-0 fill-[#0B2545]" aria-hidden="true">
                  <circle cx="12" cy="8" r="4.2" />
                  <path d="M4 20 C4 15.8, 7.6 13.5, 12 13.5 C16.4 13.5, 20 15.8, 20 20 Z" />
                </svg>
                <span className="text-[9.5pt] font-extrabold text-[#0B2545]">اسم الزبون:</span>
              </div>
              <div className="flex min-h-[9mm] flex-1 items-center rounded-[7px] border-[1.4px] border-[#0B2545] bg-white px-[3mm] text-[9.5pt] font-bold text-[#0B2545]">
                {customerNameText}
              </div>
            </div>

            {/* Row 2: Phone Number (LTR value inside RTL row) */}
            <div className="flex items-center gap-[2.5mm]">
              <div className="flex w-[33mm] shrink-0 items-center gap-[2mm]">
                <svg viewBox="0 0 24 24" className="h-[5mm] w-[5mm] shrink-0 fill-[#0B2545]" aria-hidden="true">
                  <path d="M6.6 10.8 C8.1 13.7, 10.3 15.9, 13.2 17.4 L15.4 15.2 C15.7 14.9, 16.1 14.8, 16.5 15 C17.6 15.4, 18.8 15.6, 20 15.6 C20.6 15.6, 21 16, 21 16.6 L21 20 C21 20.6, 20.6 21, 20 21 C10.6 21, 3 13.4, 3 4 C3 3.4, 3.4 3, 4 3 L7.4 3 C8 3, 8.4 3.4, 8.4 4 C8.4 5.2, 8.6 6.4, 9 7.5 C9.2 7.9, 9.1 8.3, 8.8 8.6 Z" />
                </svg>
                <span className="text-[9.5pt] font-extrabold text-[#0B2545]">رقم الهاتف:</span>
              </div>
              <div className="flex min-h-[9mm] flex-1 items-center justify-end rounded-[7px] border-[1.4px] border-[#0B2545] bg-white px-[3mm] text-[9.5pt] font-bold text-[#0B2545]">
                <span style={{ direction: "ltr", unicodeBidi: "isolate", fontVariantNumeric: "tabular-nums" }}>
                  {customerPhoneText}
                </span>
              </div>
            </div>

            {/* Row 3: Customer Address */}
            <div className="flex items-center gap-[2.5mm]">
              <div className="flex w-[33mm] shrink-0 items-center gap-[2mm]">
                <svg viewBox="0 0 24 24" className="h-[5mm] w-[5mm] shrink-0 fill-[#0B2545]" aria-hidden="true">
                  <path d="M12 2 C8.1 2, 5 5.1, 5 9 C5 14.2, 12 22, 12 22 C12 22, 19 14.2, 19 9 C19 5.1, 15.9 2, 12 2 Z M12 11.5 C10.6 11.5, 9.5 10.4, 9.5 9 C9.5 7.6, 10.6 6.5, 12 6.5 C13.4 6.5, 14.5 7.6, 14.5 9 C14.5 10.4, 13.4 11.5, 12 11.5 Z" />
                </svg>
                <span className="text-[9.5pt] font-extrabold text-[#0B2545]">عنوان الزبون:</span>
              </div>
              <div className="flex min-h-[9mm] flex-1 items-center rounded-[7px] border-[1.4px] border-[#0B2545] bg-white px-[3mm] text-[9pt] font-bold text-[#0B2545]">
                {customerAddressText}
              </div>
            </div>

            {/* Row 4: Driver Name */}
            <div className="flex items-center gap-[2.5mm]">
              <div className="flex w-[33mm] shrink-0 items-center gap-[2mm]">
                <svg viewBox="0 0 24 24" className="h-[5mm] w-[5mm] shrink-0 fill-[#0B2545]" aria-hidden="true">
                  <path d="M7 5 L17 5 L18 8 L6 8 Z" />
                  <circle cx="12" cy="11" r="3" />
                  <path d="M5 21 C5 17.5, 8 15.5, 12 15.5 C16 15.5, 19 17.5, 19 21 Z" />
                </svg>
                <span className="text-[9.5pt] font-extrabold text-[#0B2545]">اسم السائق:</span>
              </div>
              <div className="flex min-h-[9mm] flex-1 items-center rounded-[7px] border-[1.4px] border-[#0B2545] bg-white px-[3mm] text-[9.5pt] font-bold text-[#0B2545]">
                {driverNameText}
              </div>
            </div>
          </div>

          {/* SPLIT 2-COLUMN FINANCIAL ROW: Right = المبلغ (IQD) | Left = الحساب (واصل / غير واصل) */}
          <div className="grid grid-cols-2 gap-[3.5mm] pt-[1mm]">
            {/* Amount Box (Right) */}
            <div className="relative pt-[3.5mm]">
              <div className="absolute top-0 left-1/2 z-10 flex -translate-x-1/2 items-center gap-[1.8mm] rounded-full bg-[#0B2545] px-[6mm] py-[1.2mm] text-[10pt] font-extrabold text-white">
                <span>المبلغ</span>
                {/* Gold Money Bag Icon */}
                <svg viewBox="0 0 24 24" className="h-[4.6mm] w-[4.6mm]" aria-hidden="true">
                  <path d="M9 3 L15 3 L13.8 6.5 L10.2 6.5 Z" fill="#D4A637" />
                  <path
                    d="M10 6.5 C6 9, 4.5 13, 5.5 17.5 C6.3 20, 9 21, 12 21 C15 21, 17.7 20, 18.5 17.5 C19.5 13, 18 9, 14 6.5 Z"
                    fill="#F2CE6B"
                  />
                  <text x="12" y="16.5" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#0B2545">
                    $
                  </text>
                </svg>
              </div>
              <div
                className="flex h-[18mm] items-center gap-[2mm] rounded-[10px] border-[1.6px] border-[#0B2545] bg-white px-[3mm] pt-[3.5mm] pb-[2mm]"
                style={{ direction: "ltr", unicodeBidi: "isolate" }}
              >
                <span className="shrink-0 text-[11pt] font-extrabold text-[#0B2545]">IQD</span>
                <div
                  className="flex h-[10.5mm] flex-1 items-center justify-center rounded-[7px] border-[1.4px] border-[#0B2545] bg-white px-[2mm] text-[12pt] font-extrabold text-[#0B2545]"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {amountText}
                </div>
              </div>
            </div>

            {/* Account Settlement Status Box (Left) */}
            <div className="relative pt-[3.5mm]">
              <div className="absolute top-0 left-1/2 z-10 flex -translate-x-1/2 items-center gap-[1.8mm] rounded-full bg-[#0B2545] px-[6mm] py-[1.2mm] text-[10pt] font-extrabold text-white">
                <span>الحساب</span>
                {/* Gold Wallet Icon */}
                <svg viewBox="0 0 24 24" className="h-[4.6mm] w-[4.6mm]" aria-hidden="true">
                  <rect x="3" y="6" width="18" height="13" rx="2.5" fill="#F2CE6B" />
                  <path d="M3 8.5 C3 6.8, 4.3 5.5, 6 5.5 L16 5.5 L16 8.5 Z" fill="#D4A637" />
                  <rect x="15" y="11" width="6.5" height="4" rx="1.2" fill="#0B2545" />
                  <circle cx="17.5" cy="13" r="0.9" fill="#F2CE6B" />
                </svg>
              </div>
              <div className="flex h-[18mm] items-center justify-around rounded-[10px] border-[1.6px] border-[#0B2545] bg-white px-[2.5mm] pt-[3.5mm] pb-[2mm]">
                <div className="flex items-center gap-[1.8mm]">
                  <span className="flex h-[6mm] w-[6mm] items-center justify-center rounded-[4px] border-[1.6px] border-[#0B2545] bg-white text-[10pt] font-black text-[#0B2545]">
                    {isPaid === true ? "✓" : ""}
                  </span>
                  <span className="text-[10pt] font-extrabold text-[#0B2545]">واصل</span>
                </div>
                <div className="flex items-center gap-[1.8mm]">
                  <span className="flex h-[6mm] w-[6mm] items-center justify-center rounded-[4px] border-[1.6px] border-[#0B2545] bg-white text-[10pt] font-black text-[#0B2545]">
                    {isPaid === false ? "✓" : ""}
                  </span>
                  <span className="text-[10pt] font-extrabold text-[#0B2545]">غير واصل</span>
                </div>
              </div>
            </div>
          </div>

          {/* FULL-WIDTH NOTES BOX */}
          <div className="flex flex-1 flex-col overflow-hidden rounded-[11px] border-[1.6px] border-[#0B2545] bg-white">
            <div className="flex items-center justify-center gap-[1.8mm] bg-[#0B2545] px-[4mm] py-[1.4mm] text-[10pt] font-extrabold text-white">
              <span>ملاحظات:</span>
              <svg viewBox="0 0 24 24" className="h-[4mm] w-[4mm] fill-current" aria-hidden="true">
                <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
              </svg>
            </div>
            <div className="flex-1 p-[2.8mm] text-[9pt] font-medium leading-[1.45] text-[#0B2545]">
              {notesText}
            </div>
          </div>
        </div>

        {/* BOTTOM NAVY & GOLD CURVED WAVE FOOTER */}
        <footer className="relative z-10 h-[21mm] w-full overflow-hidden">
          <svg
            viewBox="0 0 560 95"
            className="absolute inset-0 h-full w-full"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="bottomWaveGold" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#B88318" />
                <stop offset="45%" stopColor="#F5D77F" />
                <stop offset="100%" stopColor="#C49225" />
              </linearGradient>
            </defs>
            {/* Gold outer wave */}
            <path
              d="M0 10 C120 42, 230 56, 350 28 C440 8, 510 14, 560 2 L560 95 L0 95 Z"
              fill="url(#bottomWaveGold)"
            />
            {/* Main Navy Wave */}
            <path
              d="M0 24 C115 58, 225 66, 345 35 C435 12, 505 18, 560 12 L560 95 L0 95 Z"
              fill="#0B2545"
            />
            {/* Subtle bottom-left gold ribbon */}
            <path
              d="M0 44 C70 76, 155 92, 240 95 L0 95 Z"
              fill="url(#bottomWaveGold)"
              opacity="0.92"
            />
          </svg>

          <div className="relative z-10 flex h-full items-end justify-between px-[6mm] pb-[3.2mm]">
            {/* Right side (RTL Start): Thank you message */}
            <div className="text-[10.5pt] font-extrabold text-white drop-shadow-sm">
              شكراً لاختياركم شركة طير السعد
            </div>

            {/* Left side (RTL End): Website + Gold Globe Icon */}
            <div
              className="flex items-center gap-[1.8mm] text-[9.5pt] font-extrabold tracking-[0.04em] text-white"
              style={{ direction: "ltr", unicodeBidi: "isolate" }}
            >
              <svg viewBox="0 0 24 24" className="h-[4.6mm] w-[4.6mm] stroke-[#F2CE6B]" fill="none" strokeWidth="1.8">
                <circle cx="12" cy="12" r="9.5" />
                <ellipse cx="12" cy="12" rx="4.5" ry="9.5" />
                <line x1="2.5" y1="12" x2="21.5" y2="12" />
                <line x1="4" y1="7.5" x2="20" y2="7.5" />
                <line x1="4" y1="16.5" x2="20" y2="16.5" />
              </svg>
              <span>WWW.TAYERALSAAD.COM</span>
            </div>
          </div>
        </footer>
      </article>
    </div>
  );
}
