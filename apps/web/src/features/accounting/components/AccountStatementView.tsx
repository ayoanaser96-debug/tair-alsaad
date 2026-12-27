import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Clock,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  fetchAdminAccountingOwnerDetailApi,
  fetchDriverAccountingEntriesApi,
  fetchDriverAccountingSettlementsApi,
  fetchDriverAccountingSummaryApi,
  fetchMerchantAccountingEntriesApi,
  fetchMerchantAccountingSettlementsApi,
  fetchMerchantAccountingSummaryApi,
  postAdminAdjustmentApi,
  postAdminSettlementApi,
  type DriverAccountingSummary,
  type LedgerBucket,
  type LedgerDirection,
  type LedgerEntryRow,
  type LedgerEntryType,
  type LedgerOwnerType,
  type MerchantAccountingSummary,
  type SettlementKind,
  type SettlementMethod,
} from "@/features/accounting/api";
import { cn } from "@/lib/utils";

type Props = {
  mode: "owner" | "admin";
  ownerType: LedgerOwnerType;
  ownerId?: string;
  ownerName?: string;
  ownerPhone?: string;
  onChanged?: () => void;
};

const ENTRY_TYPE_LABELS: Record<LedgerEntryType, string> = {
  cod_collected: "تحصيل شحنة (داخل)",
  delivery_fee: "أجرة توصيل",
  return_fee: "أجرة إرجاع",
  merchant_payout: "دفعة استحصال للتاجر",
  cod_held: "مقبوض من الزبون (ذمة)",
  driver_cash_handover: "تسليم كاش للصندوق",
  driver_commission: "عمولة توصيل مستحقة",
  driver_payout: "صرف عمولة السائق",
  adjustment: "تسوية يدوية",
  reversal: "قيد عكسي",
};

const BUCKET_LABELS: Record<LedgerBucket, string> = {
  balance: "حساب التاجر",
  cod: "ذمة الكاش",
  commission: "العمولات",
};

const METHOD_LABELS: Record<SettlementMethod, string> = {
  cash: "نقداً (كاش)",
  zain_cash: "زين كاش",
  qi_card: "كي كارد",
  bank_transfer: "تحويل مصرفي",
};

const KIND_LABELS: Record<SettlementKind, string> = {
  merchant_payout: "دفعة استحصال للتاجر",
  driver_handover: "استلام كاش من السائق",
  driver_commission_payout: "صرف عمولة السائق",
};

function fmtIqd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString("en-US")} د.ع`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-IQ", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    numberingSystem: "latn",
  });
}

export function AccountStatementView({ mode, ownerType, ownerId, ownerName, ownerPhone, onChanged }: Props) {
  const qc = useQueryClient();

  // Filters
  const [page, setPage] = useState(1);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [trackingNo, setTrackingNo] = useState("");
  const [entryType, setEntryType] = useState("");
  const [bucketFilter, setBucketFilter] = useState("");

  // Admin modals
  const [settlementKind, setSettlementKind] = useState<SettlementKind | null>(null);
  const [stlAmount, setStlAmount] = useState("");
  const [stlMethod, setStlMethod] = useState<SettlementMethod>("cash");
  const [stlRef, setStlRef] = useState("");
  const [stlNote, setStlNote] = useState("");

  const [adjOpen, setAdjOpen] = useState(false);
  const [adjBucket, setAdjBucket] = useState<LedgerBucket>(ownerType === "merchant" ? "balance" : "cod");
  const [adjDirection, setAdjDirection] = useState<LedgerDirection>("credit");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjNote, setAdjNote] = useState("");

  const [reverseTarget, setReverseTarget] = useState<LedgerEntryRow | null>(null);
  const [reverseNote, setReverseNote] = useState("");
  const [busy, setBusy] = useState(false);

  const filterParams = {
    page,
    limit: 20,
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    ...(trackingNo.trim() ? { trackingNo: trackingNo.trim() } : {}),
    ...(entryType ? { entryType } : {}),
    ...(bucketFilter ? { bucket: bucketFilter } : {}),
  };

  // Owner queries
  const ownerSummaryQ = useQuery<MerchantAccountingSummary | DriverAccountingSummary>({
    queryKey: ["accounting", "owner", ownerType, "summary"],
    queryFn: async (): Promise<MerchantAccountingSummary | DriverAccountingSummary> =>
      ownerType === "merchant" ? fetchMerchantAccountingSummaryApi() : fetchDriverAccountingSummaryApi(),
    enabled: mode === "owner",
    retry: false,
  });

  const ownerEntriesQ = useQuery({
    queryKey: ["accounting", "owner", ownerType, "entries", filterParams],
    queryFn: () =>
      ownerType === "merchant"
        ? fetchMerchantAccountingEntriesApi(filterParams)
        : fetchDriverAccountingEntriesApi(filterParams),
    enabled: mode === "owner",
    retry: false,
  });

  const ownerSettlementsQ = useQuery({
    queryKey: ["accounting", "owner", ownerType, "settlements"],
    queryFn: () =>
      ownerType === "merchant"
        ? fetchMerchantAccountingSettlementsApi({ page: 1, limit: 50 })
        : fetchDriverAccountingSettlementsApi({ page: 1, limit: 50 }),
    enabled: mode === "owner",
    retry: false,
  });

  // Admin query
  const adminDetailQ = useQuery({
    queryKey: ["accounting", "admin", ownerType, ownerId, filterParams],
    queryFn: () => fetchAdminAccountingOwnerDetailApi(ownerType, ownerId!, filterParams),
    enabled: mode === "admin" && Boolean(ownerId),
    retry: false,
  });

  const summary = mode === "admin" ? adminDetailQ.data?.summary : ownerSummaryQ.data;
  const entriesData = mode === "admin" ? adminDetailQ.data?.entries : ownerEntriesQ.data;
  const settlementsData = mode === "admin" ? adminDetailQ.data?.settlements : ownerSettlementsQ.data;
  const displayOwnerName = ownerName ?? adminDetailQ.data?.owner?.name;
  const displayOwnerPhone = ownerPhone ?? adminDetailQ.data?.owner?.phone;
  const loading =
    mode === "admin"
      ? adminDetailQ.isFetching
      : ownerSummaryQ.isFetching || ownerEntriesQ.isFetching || ownerSettlementsQ.isFetching;

  function refreshAll() {
    void qc.invalidateQueries({ queryKey: ["accounting"] });
    onChanged?.();
  }

  async function submitSettlement() {
    if (!settlementKind || !ownerId) return;
    const amt = Math.round(Number(stlAmount));
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("أدخل مبلغاً صحيحاً أكبر من صفر");
      return;
    }
    setBusy(true);
    try {
      const res = await postAdminSettlementApi({
        ownerType,
        ownerId,
        kind: settlementKind,
        totalAmountIqd: amt,
        method: stlMethod,
        ...(stlRef.trim() ? { referenceCode: stlRef.trim() } : {}),
        ...(stlNote.trim() ? { note: stlNote.trim() } : {}),
      });
      toast.success(`تم تسجيل الوصل ${res.settlement.receiptNo} بنجاح`);
      setSettlementKind(null);
      setStlAmount("");
      setStlRef("");
      setStlNote("");
      refreshAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تسجيل التسوية");
    } finally {
      setBusy(false);
    }
  }

  async function submitAdjustment() {
    if (!ownerId) return;
    const amt = Math.round(Number(adjAmount));
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("أدخل مبلغاً صحيحاً");
      return;
    }
    if (adjNote.trim().length < 3) {
      toast.error("السبب إلزامي للتسوية اليدوية");
      return;
    }
    setBusy(true);
    try {
      await postAdminAdjustmentApi({
        entryType: "adjustment",
        ownerType,
        ownerId,
        bucket: ownerType === "merchant" ? "balance" : adjBucket,
        direction: adjDirection,
        amountIqd: amt,
        note: adjNote.trim(),
      });
      toast.success("تم تسجيل التسوية اليدوية بنجاح");
      setAdjOpen(false);
      setAdjAmount("");
      setAdjNote("");
      refreshAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تسجيل التسوية");
    } finally {
      setBusy(false);
    }
  }

  async function submitReversal() {
    if (!reverseTarget) return;
    if (reverseNote.trim().length < 3) {
      toast.error("السبب إلزامي للقيد العكسي");
      return;
    }
    setBusy(true);
    try {
      await postAdminAdjustmentApi({
        entryType: "reversal",
        reversedEntryId: reverseTarget.id,
        note: reverseNote.trim(),
      });
      toast.success("تم تسجيل القيد العكسي بنجاح دون حذف القيد الأصلي");
      setReverseTarget(null);
      setReverseNote("");
      refreshAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تسجيل القيد العكسي");
    } finally {
      setBusy(false);
    }
  }

  const merchantSummary =
    ownerType === "merchant" ? (summary as MerchantAccountingSummary | undefined) : undefined;
  const driverSummary =
    ownerType === "driver" ? (summary as DriverAccountingSummary | undefined) : undefined;

  return (
    <div dir="rtl" className="space-y-6">
      <style>{`@media print { .no-print { display: none !important; } }`}</style>

      {/* Header bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">
            {ownerType === "merchant" ? "كشف حساب التاجر" : "كشف حساب السائق"}
            {displayOwnerName ? ` — ${displayOwnerName}` : ""}
          </h2>
          {displayOwnerPhone ? (
            <p className="text-sm text-muted-foreground" dir="ltr">
              {displayOwnerPhone}
            </p>
          ) : null}
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={refreshAll} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4 me-1.5", loading && "animate-spin")} />
            تحديث
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4 me-1.5" />
            طباعة / PDF كشف الحساب
          </Button>
          {mode === "admin" && ownerId ? (
            <>
              {ownerType === "merchant" ? (
                <Button
                  type="button"
                  size="sm"
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                  onClick={() => {
                    setStlAmount(
                      merchantSummary && merchantSummary.remainingBalanceIqd > 0
                        ? String(merchantSummary.remainingBalanceIqd)
                        : "",
                    );
                    setSettlementKind("merchant_payout");
                  }}
                >
                  <Banknote className="h-4 w-4 me-1.5" />
                  تسجيل دفعة استحصال للتاجر
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    size="sm"
                    className="bg-blue-600 text-white hover:bg-blue-700"
                    onClick={() => {
                      setStlAmount(
                        driverSummary && driverSummary.codRemainingOwedIqd > 0
                          ? String(driverSummary.codRemainingOwedIqd)
                          : "",
                      );
                      setSettlementKind("driver_handover");
                    }}
                  >
                    <Banknote className="h-4 w-4 me-1.5" />
                    استلام كاش من السائق
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="bg-emerald-600 text-white hover:bg-emerald-700"
                    onClick={() => {
                      setStlAmount(
                        driverSummary && driverSummary.commissionRemainingIqd > 0
                          ? String(driverSummary.commissionRemainingIqd)
                          : "",
                      );
                      setSettlementKind("driver_commission_payout");
                    }}
                  >
                    <Wallet className="h-4 w-4 me-1.5" />
                    صرف عمولة السائق
                  </Button>
                </>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setAdjBucket(ownerType === "merchant" ? "balance" : "cod");
                  setAdjOpen(true);
                }}
              >
                <SlidersHorizontal className="h-4 w-4 me-1.5" />
                تسوية يدوية
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* Merchant KPI Cards */}
      {ownerType === "merchant" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Card className="border-emerald-200/70 bg-emerald-50/40 dark:bg-emerald-950/20">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5 text-emerald-700">
                <ArrowDownLeft className="h-4 w-4" />
                الداخل (مقبوضات)
              </CardDescription>
              <CardTitle className="text-xl font-bold text-emerald-800 dark:text-emerald-300">
                {fmtIqd(merchantSummary?.incomingIqd ?? 0)}
              </CardTitle>
            </CardHeader>
          </Card>

          <Card className="border-rose-200/70 bg-rose-50/40 dark:bg-rose-950/20">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5 text-rose-700">
                <ArrowUpRight className="h-4 w-4" />
                الطالع (أجور + دفعات)
              </CardDescription>
              <CardTitle className="text-xl font-bold text-rose-800 dark:text-rose-300">
                {fmtIqd(merchantSummary?.outgoingIqd ?? 0)}
              </CardTitle>
            </CardHeader>
          </Card>

          <Card className="border-blue-300 bg-blue-50/60 dark:bg-blue-950/30">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5 font-semibold text-blue-700">
                <Wallet className="h-4 w-4" />
                الباقي له (المستحق الآن)
              </CardDescription>
              <CardTitle className="text-xl font-extrabold text-blue-800 dark:text-blue-200">
                {fmtIqd(merchantSummary?.remainingBalanceIqd ?? 0)}
              </CardTitle>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5">
                <Receipt className="h-4 w-4 text-primary" />
                الاستحصال الكامل (مدفوع فعلياً)
              </CardDescription>
              <CardTitle className="text-xl font-bold">
                {fmtIqd(merchantSummary?.totalCollectedIqd ?? 0)}
              </CardTitle>
            </CardHeader>
          </Card>

          <Card className="border-amber-200/80 bg-amber-50/50 dark:bg-amber-950/20">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5 text-amber-800">
                <Clock className="h-4 w-4" />
                قيد التوصيل ({merchantSummary?.pendingInTransitCount ?? 0} شحنة)
              </CardDescription>
              <CardTitle className="text-xl font-bold text-amber-900 dark:text-amber-300">
                {fmtIqd(merchantSummary?.pendingInTransitIqd ?? 0)}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>
      ) : null}

      {/* Driver Split KPI Sections (Cash Custody vs Commissions — never mixed) */}
      {ownerType === "driver" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-amber-200">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">1. ذمة الكاش (أموال الزبائن — COD)</CardTitle>
              <CardDescription>منفصلة كلياً عن عمولات السائق لضمان دقة الصندوق</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">مقبوض من الزبائن</p>
                <p className="mt-1 text-base font-bold">{fmtIqd(driverSummary?.codCollectedIqd ?? 0)}</p>
              </div>
              <div className="rounded-lg border bg-emerald-50/60 p-3">
                <p className="text-xs text-emerald-700">مسلّم للصندوق</p>
                <p className="mt-1 text-base font-bold text-emerald-800">
                  {fmtIqd(driverSummary?.codHandedOverIqd ?? 0)}
                </p>
              </div>
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                <p className="text-xs font-semibold text-amber-800">الباقي بذمته الآن</p>
                <p className="mt-1 text-base font-extrabold text-amber-900">
                  {fmtIqd(driverSummary?.codRemainingOwedIqd ?? 0)}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-emerald-200">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">2. استحصال العمولات (أرباح السائق)</CardTitle>
              <CardDescription>تُسجّل وتُصرف بوصل مستقل عن تسليم الكاش</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">إجمالي العمولة المستحقة</p>
                <p className="mt-1 text-base font-bold">{fmtIqd(driverSummary?.commissionEarnedIqd ?? 0)}</p>
              </div>
              <div className="rounded-lg border bg-blue-50/60 p-3">
                <p className="text-xs text-blue-700">المستلَم فعلياً</p>
                <p className="mt-1 text-base font-bold text-blue-800">
                  {fmtIqd(driverSummary?.commissionPaidIqd ?? 0)}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3">
                <p className="text-xs font-semibold text-emerald-800">الباقي من عمولاته</p>
                <p className="mt-1 text-base font-extrabold text-emerald-900">
                  {fmtIqd(driverSummary?.commissionRemainingIqd ?? 0)}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Tabs: Ledger Entries | Settlement Receipts | (Driver) Recent Shipments */}
      <Tabs defaultValue="entries" className="space-y-4">
        <TabsList className="no-print">
          <TabsTrigger value="entries">كشف الحركات ({entriesData?.total ?? 0})</TabsTrigger>
          <TabsTrigger value="settlements">وصلات الاستحصال ({settlementsData?.total ?? 0})</TabsTrigger>
          {ownerType === "driver" && driverSummary?.unsettledShipments ? (
            <TabsTrigger value="shipments">الشحنات المسلمة ({driverSummary.unsettledShipments.length})</TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="entries" className="space-y-4">
          {/* Filters */}
          <Card className="no-print">
            <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
              <Input
                placeholder="بحث برقم التتبع (TS-...)"
                value={trackingNo}
                onChange={(e) => {
                  setTrackingNo(e.target.value);
                  setPage(1);
                }}
              />
              <NativeSelect
                value={entryType}
                onChange={(e) => {
                  setEntryType(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">كل أنواع الحركات</option>
                {Object.entries(ENTRY_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </NativeSelect>
              {ownerType === "driver" ? (
                <NativeSelect
                  value={bucketFilter}
                  onChange={(e) => {
                    setBucketFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">كل المحافظ (الكاش + العمولات)</option>
                  <option value="cod">ذمة الكاش فقط</option>
                  <option value="commission">العمولات فقط</option>
                </NativeSelect>
              ) : null}
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
              />
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
              />
            </CardContent>
          </Card>

          {/* Ledger Table */}
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>التاريخ</TableHead>
                    <TableHead>نوع الحركة</TableHead>
                    <TableHead>المحفظة</TableHead>
                    <TableHead>رقم الشحنة</TableHead>
                    <TableHead>الاتجاه</TableHead>
                    <TableHead className="text-end">المبلغ</TableHead>
                    <TableHead>الملاحظة</TableHead>
                    {mode === "admin" ? <TableHead className="no-print text-center">إجراء</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(entriesData?.items ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={mode === "admin" ? 8 : 7} className="py-10 text-center text-muted-foreground">
                        لا توجد حركات مالية مسجّلة حتى الآن.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (entriesData?.items ?? []).map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {fmtDate(row.createdAt)}
                        </TableCell>
                        <TableCell className="font-medium">
                          {ENTRY_TYPE_LABELS[row.entryType] ?? row.entryType}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {BUCKET_LABELS[row.bucket] ?? row.bucket}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs" dir="ltr">
                          {row.trackingNo ?? "—"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              row.direction === "credit"
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                : "border-rose-300 bg-rose-50 text-rose-800"
                            }
                          >
                            {row.direction === "credit" ? "له (+)" : "عليه (-)"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-end font-bold tabular-nums">{fmtIqd(row.amountIqd)}</TableCell>
                        <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">
                          {row.note ?? "—"}
                        </TableCell>
                        {mode === "admin" ? (
                          <TableCell className="no-print text-center">
                            {row.entryType !== "reversal" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                title="قيد عكسي"
                                onClick={() => setReverseTarget(row)}
                              >
                                <RotateCcw className="h-3.5 w-3.5 text-amber-600" />
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">عكسي</span>
                            )}
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {(entriesData?.pages ?? 1) > 1 ? (
            <div className="no-print flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                صفحة {entriesData?.page ?? 1} من {entriesData?.pages ?? 1}
              </span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  السابق
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= (entriesData?.pages ?? 1)}
                  onClick={() => setPage((p) => p + 1)}
                >
                  التالي
                </Button>
              </div>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="settlements">
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>رقم الوصل</TableHead>
                    <TableHead>التاريخ</TableHead>
                    <TableHead>النوع</TableHead>
                    <TableHead>طريقة الدفع</TableHead>
                    <TableHead>المرجع</TableHead>
                    <TableHead className="text-end">المبلغ</TableHead>
                    <TableHead>المؤكّد</TableHead>
                    <TableHead>ملاحظة</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(settlementsData?.items ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                        لا توجد وصلات استحصال مسجّلة حتى الآن.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (settlementsData?.items ?? []).map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-mono font-semibold" dir="ltr">
                          {s.receiptNo}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {fmtDate(s.confirmedAt)}
                        </TableCell>
                        <TableCell>{KIND_LABELS[s.kind] ?? s.kind}</TableCell>
                        <TableCell>{METHOD_LABELS[s.method] ?? s.method}</TableCell>
                        <TableCell className="font-mono text-xs">{s.referenceCode ?? "—"}</TableCell>
                        <TableCell className="text-end font-bold text-emerald-700">
                          {fmtIqd(s.totalAmountIqd)}
                        </TableCell>
                        <TableCell className="text-xs">{s.confirmedByName ?? "الإدارة"}</TableCell>
                        <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground">
                          {s.note ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {ownerType === "driver" && driverSummary?.unsettledShipments ? (
          <TabsContent value="shipments">
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>رقم الشحنة</TableHead>
                      <TableHead>الزبون</TableHead>
                      <TableHead>المنطقة</TableHead>
                      <TableHead className="text-end">المبلغ المقبوض (COD)</TableHead>
                      <TableHead className="text-end">عمولة السائق</TableHead>
                      <TableHead>تاريخ التسليم</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {driverSummary.unsettledShipments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                          لا توجد شحنات مسلمة بعد.
                        </TableCell>
                      </TableRow>
                    ) : (
                      driverSummary.unsettledShipments.map((s) => (
                        <TableRow key={s.id}>
                          <TableCell className="font-mono text-xs" dir="ltr">
                            {s.trackingCode}
                          </TableCell>
                          <TableCell>{s.receiverName}</TableCell>
                          <TableCell>{s.area}</TableCell>
                          <TableCell className="text-end font-semibold">{fmtIqd(s.totalCodIqd)}</TableCell>
                          <TableCell className="text-end font-semibold text-emerald-700">
                            {fmtIqd(s.commissionIqd)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{fmtDate(s.deliveredAt)}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>

      {/* Admin Settlement Dialog */}
      <Dialog open={!!settlementKind} onOpenChange={(v) => !v && setSettlementKind(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>{settlementKind ? KIND_LABELS[settlementKind] : ""}</DialogTitle>
            <DialogDescription>
              سيتم إنشاء وصل استحصال مرقّم (STL-YYYY-NNNN) وقيد محاسبي غير قابل للتعديل تلقائياً.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>المبلغ (د.ع) *</Label>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                value={stlAmount}
                onChange={(e) => setStlAmount(e.target.value)}
                placeholder="مثال: 50000"
              />
            </div>
            <div className="space-y-1">
              <Label>طريقة التسوية *</Label>
              <NativeSelect value={stlMethod} onChange={(e) => setStlMethod(e.target.value as SettlementMethod)}>
                <option value="cash">نقداً (كاش)</option>
                <option value="zain_cash">زين كاش</option>
                <option value="qi_card">كي كارد</option>
                <option value="bank_transfer">تحويل مصرفي</option>
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label>رقم المرجع / الحوالة (اختياري)</Label>
              <Input value={stlRef} onChange={(e) => setStlRef(e.target.value)} placeholder="مثال: ZC-982311" />
            </div>
            <div className="space-y-1">
              <Label>ملاحظة (اختياري)</Label>
              <Textarea rows={2} value={stlNote} onChange={(e) => setStlNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setSettlementKind(null)}>
              إلغاء
            </Button>
            <Button type="button" disabled={busy} onClick={() => void submitSettlement()}>
              تأكيد وإصدار الوصل
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Admin Manual Adjustment Dialog */}
      <Dialog open={adjOpen} onOpenChange={setAdjOpen}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>تسوية يدوية (Adjustment)</DialogTitle>
            <DialogDescription>القيد يُضاف كحركة جديدة مع حفظ السبب في سجل التدقيق.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {ownerType === "driver" ? (
              <div className="space-y-1">
                <Label>المحفظة *</Label>
                <NativeSelect value={adjBucket} onChange={(e) => setAdjBucket(e.target.value as LedgerBucket)}>
                  <option value="cod">ذمة الكاش (COD)</option>
                  <option value="commission">العمولات (Commission)</option>
                </NativeSelect>
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>الاتجاه *</Label>
              <NativeSelect value={adjDirection} onChange={(e) => setAdjDirection(e.target.value as LedgerDirection)}>
                <option value="credit">له / إضافة (Credit)</option>
                <option value="debit">عليه / خصم (Debit)</option>
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label>المبلغ (د.ع) *</Label>
              <Input type="number" min={1} value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>سبب التسوية (إلزامي) *</Label>
              <Textarea
                rows={3}
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                placeholder="اشرح سبب التسوية اليدوية..."
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setAdjOpen(false)}>
              إلغاء
            </Button>
            <Button type="button" disabled={busy} onClick={() => void submitAdjustment()}>
              حفظ التسوية
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Admin Reversal Dialog */}
      <Dialog open={!!reverseTarget} onOpenChange={(v) => !v && setReverseTarget(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>تسجيل قيد عكسي (Reversal)</DialogTitle>
            <DialogDescription>
              لا يتم حذف القيد الأصلي أبداً؛ سيتم إنشاء قيد عكسي بقيمة {fmtIqd(reverseTarget?.amountIqd ?? 0)} مرتبط به.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>سبب القيد العكسي (إلزامي) *</Label>
            <Textarea
              rows={3}
              value={reverseNote}
              onChange={(e) => setReverseNote(e.target.value)}
              placeholder="مثال: تصحيح مبلغ شحنة مرتجعة..."
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setReverseTarget(null)}>
              إلغاء
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={() => void submitReversal()}>
              تأكيد القيد العكسي
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
