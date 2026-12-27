import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowRight, FileText, Loader2, Printer, QrCode } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fetchInvoiceShipmentsApi, type PrintableInvoiceShipment } from "@/features/invoices/api";
import { ThermalQrInvoice } from "@/features/invoices/components/ThermalQrInvoice";
import { BrandedReceiptInvoice } from "@/features/invoices/components/BrandedReceiptInvoice";

type InvoiceTemplate = "thermal_qr" | "branded_receipt";
type InvoiceMode = "filled" | "blank";
type PaperSize = "a5" | "a6";

export function InvoicePrintPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const ids = useMemo(
    () =>
      (searchParams.get("ids") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    [searchParams],
  );

  const rawTemplate = searchParams.get("template");
  const template: InvoiceTemplate =
    rawTemplate === "branded_receipt" || rawTemplate === "thermal_qr"
      ? rawTemplate
      : ids.length === 0
        ? "branded_receipt"
        : "thermal_qr";

  const mode: InvoiceMode =
    searchParams.get("mode") === "blank" || (ids.length === 0 && template === "branded_receipt")
      ? "blank"
      : "filled";

  const showQr = searchParams.get("showQr") !== "false";
  const paperSize: PaperSize = searchParams.get("size") === "a6" ? "a6" : "a5";
  const blankCount = Math.min(50, Math.max(1, Number(searchParams.get("count") || 4) || 4));

  const [shipments, setShipments] = useState<PrintableInvoiceShipment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode === "blank") {
      setShipments([]);
      setError(null);
      setLoading(false);
      return;
    }
    if (ids.length === 0) {
      setShipments([]);
      setError("لم يتم تحديد أي شحنات للطباعة.");
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchInvoiceShipmentsApi(ids)
      .then((res) => {
        if (cancelled) return;
        if (res.items.length === 0) {
          setError("لم يتم العثور على شحنات مطابقة للأرقام المحددة.");
        }
        setShipments(res.items);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          (err as { response?: { data?: { messageAr?: string; error?: { messageAr?: string; message?: string } } } })
            ?.response?.data?.messageAr ||
          (err as { response?: { data?: { error?: { messageAr?: string } } } })?.response?.data?.error?.messageAr ||
          (err instanceof Error ? err.message : "تعذر تحميل بيانات الفواتير للطباعة");
        setError(msg);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ids, mode]);

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  const pageCss = useMemo(() => {
    const pageRule =
      template === "thermal_qr"
        ? "@page { size: 100mm 100mm; margin: 0; }"
        : paperSize === "a6"
          ? "@page { size: A6 portrait; margin: 3mm; }"
          : "@page { size: A5 portrait; margin: 4mm; }";

    return `
      ${pageRule}
      @media print {
        html, body {
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        .no-print {
          display: none !important;
        }
        .invoice-print-canvas {
          padding: 0 !important;
          margin: 0 !important;
          background: #ffffff !important;
          gap: 0 !important;
        }
        .invoice-page-sheet {
          box-shadow: none !important;
          margin: 0 !important;
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }
        .invoice-page-sheet:not(:last-child) {
          break-after: page !important;
          page-break-after: always !important;
        }
      }
    `;
  }, [template, paperSize]);

  const effectiveBlankItems = useMemo(
    () => (mode === "blank" ? Array.from({ length: blankCount }, (_, i) => i) : []),
    [mode, blankCount],
  );

  const sheetCount = mode === "blank" ? effectiveBlankItems.length : shipments.length;

  return (
    <div dir="rtl" className="min-h-screen bg-slate-100 text-slate-900">
      <style>{pageCss}</style>

      {/* SCREEN-ONLY PRINT TOOLBAR */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="gap-1.5">
              <ArrowRight className="h-4 w-4" />
              رجوع
            </Button>
            <span className="h-5 w-px bg-slate-200" />
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.set("template", "thermal_qr");
                  if (mode === "blank" && ids.length > 0) next.set("mode", "filled");
                  setSearchParams(next, { replace: true });
                }}
                disabled={mode === "blank" && ids.length === 0}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  template === "thermal_qr"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900 disabled:opacity-40"
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                ملصق حراري (QR)
              </button>
              <button
                type="button"
                onClick={() => updateParam("template", "branded_receipt")}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  template === "branded_receipt"
                    ? "bg-[#0B2545] text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                فاتورة رسمية ملونة
              </button>
            </div>

            {template === "thermal_qr" ? (
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={showQr}
                  onChange={(e) => updateParam("showQr", e.target.checked ? "true" : "false")}
                  className="h-3.5 w-3.5 accent-slate-900"
                />
                <span>إظهار رموز QR</span>
              </label>
            ) : (
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => updateParam("size", "a5")}
                  className={`rounded px-2.5 py-1 font-semibold ${
                    paperSize === "a5" ? "bg-[#0B2545] text-white" : "text-slate-600"
                  }`}
                >
                  A5
                </button>
                <button
                  type="button"
                  onClick={() => updateParam("size", "a6")}
                  className={`rounded px-2.5 py-1 font-semibold ${
                    paperSize === "a6" ? "bg-[#0B2545] text-white" : "text-slate-600"
                  }`}
                >
                  A6
                </button>
              </div>
            )}

            <Badge variant="outline" className="text-xs">
              {mode === "blank" ? `دفتر فارغ (${blankCount} نسخ)` : `مُعبّأة (${sheetCount} فاتورة)`}
            </Badge>

            {mode === "blank" ? (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-500">العدد:</span>
                <select
                  value={blankCount}
                  onChange={(e) => updateParam("count", e.target.value)}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium"
                >
                  {[1, 2, 4, 8, 10, 20, 50].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <Button
            type="button"
            onClick={() => window.print()}
            disabled={loading || !!error || sheetCount === 0}
            className="gap-2 bg-[#0B2545] text-white hover:bg-[#133560]"
          >
            <Printer className="h-4 w-4" />
            طباعة الآن
          </Button>
        </div>
      </header>

      {/* PRINT SHEETS CANVAS */}
      <main className="invoice-print-canvas flex flex-col items-center gap-6 px-4 py-8">
        {loading ? (
          <div className="no-print flex flex-col items-center gap-3 py-20 text-slate-600">
            <Loader2 className="h-8 w-8 animate-spin text-[#0B2545]" />
            <p className="text-sm font-medium">جاري تجهيز الفواتير للطباعة...</p>
          </div>
        ) : error ? (
          <div className="no-print max-w-md rounded-xl border border-red-200 bg-red-50 p-6 text-center text-red-800">
            <AlertCircle className="mx-auto mb-2 h-8 w-8 text-red-600" />
            <p className="font-bold">تعذر عرض الفواتير</p>
            <p className="mt-1 text-sm">{error}</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => navigate(-1)}>
              العودة للخلف
            </Button>
          </div>
        ) : mode === "blank" ? (
          effectiveBlankItems.map((idx) => (
            <div key={`blank-${idx}`} className="invoice-page-sheet shadow-lg">
              <BrandedReceiptInvoice mode="blank" paperSize={paperSize} />
            </div>
          ))
        ) : template === "thermal_qr" ? (
          shipments.map((s) => (
            <div key={s.id} className="invoice-page-sheet shadow-lg">
              <ThermalQrInvoice shipment={s} showQr={showQr} />
            </div>
          ))
        ) : (
          shipments.map((s) => (
            <div key={s.id} className="invoice-page-sheet shadow-lg">
              <BrandedReceiptInvoice shipment={s} mode="filled" paperSize={paperSize} />
            </div>
          ))
        )}
      </main>
    </div>
  );
}
