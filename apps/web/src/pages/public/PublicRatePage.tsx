import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, Loader2, Star, Truck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { fetchPublicRateApi, submitPublicRateApi, type PublicRateShipmentInfo } from "@/features/invoices/api";

export function PublicRatePage() {
  const { token = "" } = useParams();
  const [info, setInfo] = useState<PublicRateShipmentInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stars, setStars] = useState<number>(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("رابط التقييم غير صالح");
      setLoading(false);
      return;
    }
    fetchPublicRateApi(token)
      .then((res) => {
        setInfo(res);
        if (res.alreadyRated && res.existingStars) {
          setStars(res.existingStars);
          setSubmitted(true);
        }
      })
      .catch(() => setError("رابط التقييم غير صالح أو منتهي الصلاحية."))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setSubmitting(true);
    setError(null);
    try {
      await submitPublicRateApi(token, stars, comment);
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إرسال التقييم");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <Card className="w-full max-w-md border-slate-200 shadow-lg">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[#0B2545] text-amber-300">
            <Truck className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl text-[#0B2545]">شركة طير السعد — تقييم المندوب</CardTitle>
          <CardDescription>رأيك يساعدنا على تقديم خدمة توصيل أسرع وأفضل</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-7 w-7 animate-spin text-[#0B2545]" />
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-center text-sm text-red-700">
              {error}
            </div>
          ) : submitted ? (
            <div className="space-y-3 py-6 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <p className="text-lg font-bold text-slate-900">شكراً لتقييمك!</p>
              <p className="text-sm text-slate-600">
                تم تسجيل تقييمك للشحنة{" "}
                <span className="font-mono font-semibold" dir="ltr">
                  {info?.trackingCode}
                </span>{" "}
                بنجاح.
              </p>
              <div className="flex justify-center gap-1 pt-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`h-6 w-6 ${n <= stars ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
              <div className="rounded-lg bg-slate-100 p-3 text-center text-sm">
                <span className="text-slate-600">رقم الشحنة: </span>
                <span className="font-mono font-bold text-[#0B2545]" dir="ltr">
                  {info?.trackingCode}
                </span>
                {info?.driverFirstName ? (
                  <p className="mt-1 text-xs text-slate-600">المندوب: {info.driverFirstName}</p>
                ) : null}
              </div>

              <div className="space-y-2 text-center">
                <p className="text-sm font-semibold">كيف كانت تجربتك مع المندوب؟</p>
                <div className="flex justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setStars(n)}
                      className="rounded-full p-1 transition-transform hover:scale-110"
                      aria-label={`${n} نجوم`}
                    >
                      <Star
                        className={`h-9 w-9 ${n <= stars ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700" htmlFor="rate-comment">
                  ملاحظة اختيارية
                </label>
                <Textarea
                  id="rate-comment"
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="اكتب ملاحظتك حول سرعة وتعامل المندوب..."
                />
              </div>

              <Button type="submit" disabled={submitting} className="w-full bg-[#0B2545] text-white hover:bg-[#133560]">
                {submitting ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
                إرسال التقييم
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
