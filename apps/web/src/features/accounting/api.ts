import { unwrap } from "@/lib/api/adapters";
import { apiRequestUnchecked } from "@/lib/api/client";

export type LedgerOwnerType = "merchant" | "driver";
export type LedgerDirection = "credit" | "debit";
export type LedgerBucket = "balance" | "commission" | "cod";
export type LedgerEntryType =
  | "cod_collected"
  | "delivery_fee"
  | "return_fee"
  | "merchant_payout"
  | "cod_held"
  | "driver_cash_handover"
  | "driver_commission"
  | "driver_payout"
  | "adjustment"
  | "reversal";

export type SettlementKind = "merchant_payout" | "driver_handover" | "driver_commission_payout";
export type SettlementMethod = "cash" | "zain_cash" | "qi_card" | "bank_transfer";

export type MerchantAccountingSummary = {
  ownerType: "merchant";
  ownerId: string;
  incomingIqd: number;
  outgoingIqd: number;
  totalCollectedIqd: number;
  remainingBalanceIqd: number;
  pendingInTransitIqd: number;
  pendingInTransitCount: number;
  deliveredCount: number;
};

export type DriverUnsettledShipment = {
  id: string;
  trackingCode: string;
  receiverName: string;
  area: string;
  totalCodIqd: number;
  commissionIqd: number;
  deliveredAt: string;
};

export type DriverAccountingSummary = {
  ownerType: "driver";
  ownerId: string;
  codCollectedIqd: number;
  codHandedOverIqd: number;
  codRemainingOwedIqd: number;
  commissionEarnedIqd: number;
  commissionPaidIqd: number;
  commissionRemainingIqd: number;
  deliveredCount: number;
  unsettledShipments?: DriverUnsettledShipment[];
};

export type LedgerEntryRow = {
  id: string;
  idempotencyKey: string;
  ownerType: LedgerOwnerType;
  ownerId: string;
  shipmentId: string | null;
  trackingNo: string | null;
  settlementId: string | null;
  reversedEntryId: string | null;
  direction: LedgerDirection;
  bucket: LedgerBucket;
  entryType: LedgerEntryType;
  amountIqd: number;
  status: "pending" | "posted" | "voided";
  note: string | null;
  createdBy: string;
  createdAt: string;
};

export type SettlementRow = {
  id: string;
  receiptNo: string;
  ownerType: LedgerOwnerType;
  ownerId: string;
  kind: SettlementKind;
  totalAmountIqd: number;
  method: SettlementMethod;
  referenceCode: string | null;
  proofImageUrl: string | null;
  entryIds: string[];
  note: string | null;
  confirmedBy: string;
  confirmedByName?: string;
  confirmedAt: string;
};

export type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
};

export type EntryFilterParams = {
  page?: number;
  limit?: number;
  dateFrom?: string;
  dateTo?: string;
  trackingNo?: string;
  entryType?: string;
  bucket?: string;
};

export type AdminAccountingOverview = {
  totalCashOwedByDriversIqd: number;
  totalOwedToMerchantsIqd: number;
  totalUnpaidDriverCommissionsIqd: number;
  netCompanyMarginIqd: number;
  todayCashInIqd: number;
  todayCashOutIqd: number;
  todayMovementsCount: number;
};

export type AdminMerchantAccountingRow = MerchantAccountingSummary & {
  id: string;
  name: string;
  phone: string;
};

export type AdminDriverAccountingRow = DriverAccountingSummary & {
  id: string;
  userId: string;
  name: string;
  phone: string;
  status: string;
  isOnline: boolean;
};

export async function fetchMerchantAccountingSummaryApi(): Promise<MerchantAccountingSummary> {
  const raw = await apiRequestUnchecked<unknown>({ method: "GET", url: "/merchant/accounting/summary" });
  return unwrap<MerchantAccountingSummary>(raw);
}

export async function fetchMerchantAccountingEntriesApi(
  params?: EntryFilterParams,
): Promise<Paginated<LedgerEntryRow>> {
  const raw = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: "/merchant/accounting/entries",
    params,
  });
  return unwrap<Paginated<LedgerEntryRow>>(raw);
}

export async function fetchMerchantAccountingSettlementsApi(
  params?: { page?: number; limit?: number },
): Promise<Paginated<SettlementRow>> {
  const raw = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: "/merchant/accounting/settlements",
    params,
  });
  return unwrap<Paginated<SettlementRow>>(raw);
}

export async function fetchDriverAccountingSummaryApi(): Promise<DriverAccountingSummary> {
  const raw = await apiRequestUnchecked<unknown>({ method: "GET", url: "/driver/accounting/summary" });
  return unwrap<DriverAccountingSummary>(raw);
}

export async function fetchDriverAccountingEntriesApi(
  params?: EntryFilterParams,
): Promise<Paginated<LedgerEntryRow>> {
  const raw = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: "/driver/accounting/entries",
    params,
  });
  return unwrap<Paginated<LedgerEntryRow>>(raw);
}

export async function fetchDriverAccountingSettlementsApi(
  params?: { page?: number; limit?: number },
): Promise<Paginated<SettlementRow>> {
  const raw = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: "/driver/accounting/settlements",
    params,
  });
  return unwrap<Paginated<SettlementRow>>(raw);
}

export async function fetchAdminAccountingOverviewApi(): Promise<AdminAccountingOverview> {
  const raw = await apiRequestUnchecked<unknown>({ method: "GET", url: "/admin/accounting/overview" });
  return unwrap<AdminAccountingOverview>(raw);
}

export async function fetchAdminAccountingMerchantsApi(params?: {
  search?: string;
  sort?: string;
}): Promise<{ items: AdminMerchantAccountingRow[]; total: number }> {
  const raw = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: "/admin/accounting/merchants",
    params,
  });
  return unwrap<{ items: AdminMerchantAccountingRow[]; total: number }>(raw);
}

export async function fetchAdminAccountingDriversApi(params?: {
  search?: string;
  sort?: string;
}): Promise<{ items: AdminDriverAccountingRow[]; total: number }> {
  const raw = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: "/admin/accounting/drivers",
    params,
  });
  return unwrap<{ items: AdminDriverAccountingRow[]; total: number }>(raw);
}

export async function fetchAdminAccountingOwnerDetailApi(
  ownerType: LedgerOwnerType,
  ownerId: string,
  params?: EntryFilterParams,
): Promise<{
  owner: { id: string; name: string; phone: string };
  summary: MerchantAccountingSummary | DriverAccountingSummary;
  entries: Paginated<LedgerEntryRow>;
  settlements: Paginated<SettlementRow>;
}> {
  const segment = ownerType === "merchant" ? "merchants" : "drivers";
  const raw = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: `/admin/accounting/${segment}/${encodeURIComponent(ownerId)}`,
    params,
  });
  return unwrap(raw);
}

export async function postAdminSettlementApi(payload: {
  ownerType: LedgerOwnerType;
  ownerId: string;
  kind: SettlementKind;
  totalAmountIqd: number;
  method: SettlementMethod;
  referenceCode?: string;
  note?: string;
}) {
  const raw = await apiRequestUnchecked<unknown>({
    method: "POST",
    url: "/admin/settlements",
    data: payload,
  });
  return unwrap<{ settlement: SettlementRow }>(raw);
}

export async function postAdminAdjustmentApi(payload: {
  entryType: "adjustment" | "reversal";
  ownerType?: LedgerOwnerType;
  ownerId?: string;
  bucket?: LedgerBucket;
  direction?: LedgerDirection;
  amountIqd?: number;
  reversedEntryId?: string;
  note: string;
}) {
  const raw = await apiRequestUnchecked<unknown>({
    method: "POST",
    url: "/admin/ledger/adjustments",
    data: payload,
  });
  return unwrap<{ entry: LedgerEntryRow }>(raw);
}
