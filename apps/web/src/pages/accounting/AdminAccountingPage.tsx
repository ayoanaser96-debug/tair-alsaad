import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Banknote, Building2, Coins, RefreshCw, Truck, Users, Wallet } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  fetchAdminAccountingDriversApi,
  fetchAdminAccountingMerchantsApi,
  fetchAdminAccountingOverviewApi,
  type LedgerOwnerType,
} from "@/features/accounting/api";
import { AccountStatementView } from "@/features/accounting/components/AccountStatementView";
import { AdminHeader } from "@/features/admin/components/AdminHeader";
import { PermissionGate } from "@/features/admin/components/PermissionGate";
import { cn } from "@/lib/utils";

function fmtIqd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString("en-US")} د.ع`;
}

export function AdminAccountingPage() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<{
    ownerType: LedgerOwnerType;
    ownerId: string;
    name: string;
    phone: string;
  } | null>(null);

  const [merchantSearch, setMerchantSearch] = useState("");
  const [merchantSort, setMerchantSort] = useState("remaining_desc");
  const [driverSearch, setDriverSearch] = useState("");
  const [driverSort, setDriverSort] = useState("cod_desc");

  const overviewQ = useQuery({
    queryKey: ["accounting", "admin", "overview"],
    queryFn: fetchAdminAccountingOverviewApi,
    retry: false,
  });

  const merchantsQ = useQuery({
    queryKey: ["accounting", "admin", "merchants", merchantSearch, merchantSort],
    queryFn: () => fetchAdminAccountingMerchantsApi({ search: merchantSearch, sort: merchantSort }),
    retry: false,
  });

  const driversQ = useQuery({
    queryKey: ["accounting", "admin", "drivers", driverSearch, driverSort],
    queryFn: () => fetchAdminAccountingDriversApi({ search: driverSearch, sort: driverSort }),
    retry: false,
  });

  const ov = overviewQ.data;

  function refreshAll() {
    void qc.invalidateQueries({ queryKey: ["accounting"] });
  }

  return (
    <PermissionGate page="payments">
      <div dir="rtl" className="space-y-6">
        <AdminHeader />

        {selected ? (
          <div className="space-y-4">
            <Button type="button" variant="outline" size="sm" onClick={() => setSelected(null)}>
              <ArrowRight className="h-4 w-4 me-1.5" />
              العودة إلى قائمة الحسابات
            </Button>
            <AccountStatementView
              mode="admin"
              ownerType={selected.ownerType}
              ownerId={selected.ownerId}
              ownerName={selected.name}
              ownerPhone={selected.phone}
              onChanged={refreshAll}
            />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold">النظام المحاسبي الموحّد (طير السعد)</h1>
                <p className="text-sm text-muted-foreground">
                  مصدر واحد للحقيقة المالية بين التجار والسائقين والصندوق مع دفتر قيود غير قابل للتعديل.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={refreshAll}>
                <RefreshCw className={cn("h-4 w-4 me-1.5", overviewQ.isFetching && "animate-spin")} />
                تحديث
              </Button>
            </div>

            {/* Overview KPI Cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="border-amber-200 bg-amber-50/50">
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5 text-amber-800">
                    <Truck className="h-4 w-4" />
                    إجمالي الكاش بذمة السائقين
                  </CardDescription>
                  <CardTitle className="text-xl font-extrabold text-amber-900">
                    {fmtIqd(ov?.totalCashOwedByDriversIqd ?? 0)}
                  </CardTitle>
                </CardHeader>
              </Card>

              <Card className="border-blue-200 bg-blue-50/50">
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5 text-blue-800">
                    <Wallet className="h-4 w-4" />
                    إجمالي المستحق للتجار
                  </CardDescription>
                  <CardTitle className="text-xl font-extrabold text-blue-900">
                    {fmtIqd(ov?.totalOwedToMerchantsIqd ?? 0)}
                  </CardTitle>
                </CardHeader>
              </Card>

              <Card className="border-emerald-200 bg-emerald-50/50">
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5 text-emerald-800">
                    <Building2 className="h-4 w-4" />
                    صافي هامش الشركة
                  </CardDescription>
                  <CardTitle className="text-xl font-extrabold text-emerald-900">
                    {fmtIqd(ov?.netCompanyMarginIqd ?? 0)}
                  </CardTitle>
                </CardHeader>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5">
                    <Coins className="h-4 w-4 text-primary" />
                    حركة الصندوق اليوم ({ov?.todayMovementsCount ?? 0} حركة)
                  </CardDescription>
                  <CardTitle className="text-sm font-bold">
                    <span className="text-emerald-700">داخل: {fmtIqd(ov?.todayCashInIqd ?? 0)}</span>
                    <span className="mx-2 text-muted-foreground">|</span>
                    <span className="text-rose-700">صرف: {fmtIqd(ov?.todayCashOutIqd ?? 0)}</span>
                  </CardTitle>
                </CardHeader>
              </Card>
            </div>

            <Tabs defaultValue="merchants" className="space-y-4">
              <TabsList>
                <TabsTrigger value="merchants" className="gap-1.5">
                  <Users className="h-4 w-4" />
                  التجار ({merchantsQ.data?.total ?? 0})
                </TabsTrigger>
                <TabsTrigger value="drivers" className="gap-1.5">
                  <Truck className="h-4 w-4" />
                  السائقين ({driversQ.data?.total ?? 0})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="merchants" className="space-y-4">
                <div className="flex flex-wrap gap-3">
                  <Input
                    className="max-w-xs"
                    placeholder="بحث باسم التاجر أو الرقم..."
                    value={merchantSearch}
                    onChange={(e) => setMerchantSearch(e.target.value)}
                  />
                  <NativeSelect value={merchantSort} onChange={(e) => setMerchantSort(e.target.value)}>
                    <option value="remaining_desc">الأعلى رصيداً متبقياً</option>
                    <option value="incoming_desc">الأعلى مبيعات (الداخل)</option>
                    <option value="collected_desc">الأعلى استحصالاً</option>
                  </NativeSelect>
                </div>

                <Card>
                  <CardContent className="overflow-x-auto p-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>التاجر</TableHead>
                          <TableHead>الهاتف</TableHead>
                          <TableHead className="text-end">الداخل</TableHead>
                          <TableHead className="text-end">الطالع</TableHead>
                          <TableHead className="text-end">الاستحصال الكامل</TableHead>
                          <TableHead className="text-end">الباقي له</TableHead>
                          <TableHead className="text-end">قيد التوصيل</TableHead>
                          <TableHead />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(merchantsQ.data?.items ?? []).length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                              لا يوجد تجار مطابقون للبحث.
                            </TableCell>
                          </TableRow>
                        ) : (
                          (merchantsQ.data?.items ?? []).map((m) => (
                            <TableRow
                              key={m.id}
                              className="cursor-pointer hover:bg-muted/40"
                              onClick={() =>
                                setSelected({ ownerType: "merchant", ownerId: m.id, name: m.name, phone: m.phone })
                              }
                            >
                              <TableCell className="font-semibold">{m.name}</TableCell>
                              <TableCell className="font-mono text-xs" dir="ltr">
                                {m.phone}
                              </TableCell>
                              <TableCell className="text-end text-emerald-700">{fmtIqd(m.incomingIqd)}</TableCell>
                              <TableCell className="text-end text-rose-700">{fmtIqd(m.outgoingIqd)}</TableCell>
                              <TableCell className="text-end">{fmtIqd(m.totalCollectedIqd)}</TableCell>
                              <TableCell className="text-end font-extrabold text-blue-700">
                                {fmtIqd(m.remainingBalanceIqd)}
                              </TableCell>
                              <TableCell className="text-end text-xs text-amber-700">
                                {fmtIqd(m.pendingInTransitIqd)}
                              </TableCell>
                              <TableCell>
                                <Button type="button" size="sm" variant="outline">
                                  <Banknote className="h-3.5 w-3.5 me-1" />
                                  كشف وتسوية
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="drivers" className="space-y-4">
                <div className="flex flex-wrap gap-3">
                  <Input
                    className="max-w-xs"
                    placeholder="بحث باسم السائق أو الرقم..."
                    value={driverSearch}
                    onChange={(e) => setDriverSearch(e.target.value)}
                  />
                  <NativeSelect value={driverSort} onChange={(e) => setDriverSort(e.target.value)}>
                    <option value="cod_desc">الأعلى كاشاً بذمته</option>
                    <option value="commission_desc">الأعلى عمولة غير مصروفة</option>
                  </NativeSelect>
                </div>

                <Card>
                  <CardContent className="overflow-x-auto p-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>السائق</TableHead>
                          <TableHead>الهاتف</TableHead>
                          <TableHead className="text-end">مقبوض COD</TableHead>
                          <TableHead className="text-end">مسلّم للصندوق</TableHead>
                          <TableHead className="text-end">الباقي بذمته</TableHead>
                          <TableHead className="text-end">عمولة مستحقة</TableHead>
                          <TableHead className="text-end">عمولة متبقية</TableHead>
                          <TableHead />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(driversQ.data?.items ?? []).length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                              لا يوجد سائقون مطابقون للبحث.
                            </TableCell>
                          </TableRow>
                        ) : (
                          (driversQ.data?.items ?? []).map((d) => (
                            <TableRow
                              key={d.id}
                              className="cursor-pointer hover:bg-muted/40"
                              onClick={() =>
                                setSelected({ ownerType: "driver", ownerId: d.id, name: d.name, phone: d.phone })
                              }
                            >
                              <TableCell className="font-semibold">{d.name}</TableCell>
                              <TableCell className="font-mono text-xs" dir="ltr">
                                {d.phone}
                              </TableCell>
                              <TableCell className="text-end">{fmtIqd(d.codCollectedIqd)}</TableCell>
                              <TableCell className="text-end text-emerald-700">{fmtIqd(d.codHandedOverIqd)}</TableCell>
                              <TableCell className="text-end font-extrabold text-amber-800">
                                {fmtIqd(d.codRemainingOwedIqd)}
                              </TableCell>
                              <TableCell className="text-end">{fmtIqd(d.commissionEarnedIqd)}</TableCell>
                              <TableCell className="text-end font-bold text-emerald-700">
                                {fmtIqd(d.commissionRemainingIqd)}
                              </TableCell>
                              <TableCell>
                                <Button type="button" size="sm" variant="outline">
                                  <Banknote className="h-3.5 w-3.5 me-1" />
                                  كشف وتسوية
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>
    </PermissionGate>
  );
}
