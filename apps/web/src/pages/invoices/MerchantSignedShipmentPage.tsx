import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, ArrowRight, Loader2, MapPin, Package, Phone, Printer, Truck, User } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchMerchantSignedShipmentApi, type MerchantSignedShipment } from "@/features/invoices/api";

export function MerchantSignedShipmentPage() {
  const { token = "" } = useParams();
  const [data, setData] = useState<MerchantSignedShipment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("رابط الفاتورة غير صالح.");
      setLoading(false);
      return;
    }
    fetchMerchantSignedShipmentApi(token)
      .then(setData)
      .catch((err: unknown) => {
        const msg =
          (err as { response?: { data?: { error?: { messageAr?: string } } } })?.response?.data?.error?.messageAr ||
          (err instanceof Error ? err.message : "غير مصرح بعرض تفاصيل هذه الشحنة.");
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <Button variant="outline" size="sm" asChild className="gap-1.5">
            <Link to="/dashboard">
              <ArrowRight className="h-4 w-4" />
              العودة للوحة التحكم
            </Link>
          </Button>
          {data ? (
            <Button size="sm" asChild className="gap-1.5 bg-[#0B2545] text-white">
              <Link to={`/invoices/print?ids=${encodeURIComponent(data.trackingCode)}&template=thermal_qr&mode=filled`}>
                <Printer className="h-4 w-4" />
                طباعة الفاتورة
              </Link>
            </Button>
          ) : null}
        </div>

        <Card className="border-slate-200 shadow-md">
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2 text-lg text-[#0B2545]">
              <span className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                تفاصيل شحنة التاجر (محمية)
              </span>
              {data ? (
                <Badge variant="secondary" dir="ltr" className="font-mono">
                  {data.trackingCode}
                </Badge>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-7 w-7 animate-spin text-[#0B2545]" />
              </div>
            ) : error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-center text-sm text-red-700">
                <AlertCircle className="mx-auto mb-2 h-7 w-7 text-red-600" />
                {error}
              </div>
            ) : data ? (
              <div className="space-y-4 text-sm">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border bg-white p-3">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <User className="h-3.5 w-3.5" />
                      اسم الزبون
                    </div>
                    <p className="mt-1 font-bold text-slate-900">{data.customerName}</p>
                  </div>
                  <div className="rounded-lg border bg-white p-3">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Phone className="h-3.5 w-3.5" />
                      رقم هاتف الزبون
                    </div>
                    <p className="mt-1 font-mono font-bold text-slate-900" dir="ltr">
                      {data.customerPhone || "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-white p-3 sm:col-span-2">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5" />
                      العنوان الكامل
                    </div>
                    <p className="mt-1 font-semibold text-slate-900">
                      {[data.customerCityAr, data.customerArea, data.customerStreet].filter(Boolean).join(" - ")}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-white p-3">
                    <div className="text-xs text-slate-500">المبلغ الكلي (شامل التوصيل)</div>
                    <p className="mt-1 text-base font-extrabold text-[#0B2545]" dir="ltr">
                      {data.totalAmountIqd.toLocaleString("en-US")} IQD
                    </p>
                  </div>
                  <div className="rounded-lg border bg-white p-3">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Truck className="h-3.5 w-3.5" />
                      السائق المعيّن
                    </div>
                    <p className="mt-1 font-semibold text-slate-900">
                      {data.driverName ? `${data.driverName}${data.driverPhone ? ` (${data.driverPhone})` : ""}` : "لم يُعيّن بعد"}
                    </p>
                  </div>
                </div>
                {data.notes ? (
                  <div className="rounded-lg border bg-amber-50/60 p-3">
                    <span className="font-bold text-slate-700">الملاحظات: </span>
                    <span className="text-slate-800">{data.notes}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
