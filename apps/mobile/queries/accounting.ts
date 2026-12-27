import { useQuery } from '@tanstack/react-query';

import { api, unwrapResponse } from '@/lib/api';

export type LedgerEntryItem = {
  id: string;
  ownerType: 'merchant' | 'driver';
  ownerId: string;
  shipmentId?: string | null;
  trackingNo?: string | null;
  settlementId?: string | null;
  direction: 'credit' | 'debit';
  bucket: 'balance' | 'commission' | 'cod';
  entryType: string;
  amountIqd: number;
  status: 'pending' | 'posted' | 'voided';
  note?: string | null;
  createdAt: string;
};

export type MerchantAccountingSummary = {
  ownerType: 'merchant';
  ownerId: string;
  incomingIqd: number;
  outgoingIqd: number;
  totalCollectedIqd: number;
  remainingBalanceIqd: number;
  pendingInTransitIqd: number;
  pendingInTransitCount: number;
};

export type DriverAccountingSummary = {
  ownerType: 'driver';
  ownerId: string;
  codCollectedIqd: number;
  codHandedOverIqd: number;
  codRemainingOwedIqd: number;
  commissionEarnedIqd: number;
  commissionPaidIqd: number;
  commissionRemainingIqd: number;
  deliveredCount: number;
};

export type LedgerEntriesResponse = {
  items: LedgerEntryItem[];
  page: number;
  limit: number;
  total: number;
  pages: number;
};

export const accountingKeys = {
  merchantSummary: ['accounting', 'merchant', 'summary'] as const,
  merchantEntries: ['accounting', 'merchant', 'entries'] as const,
  driverSummary: ['accounting', 'driver', 'summary'] as const,
  driverEntries: ['accounting', 'driver', 'entries'] as const,
};

export function useMerchantAccountingSummary(enabled = true) {
  return useQuery({
    queryKey: accountingKeys.merchantSummary,
    enabled,
    queryFn: async () => {
      const res = await api.get('/merchant/accounting/summary');
      return unwrapResponse<MerchantAccountingSummary>(res.data);
    },
  });
}

export function useMerchantAccountingEntries(enabled = true) {
  return useQuery({
    queryKey: accountingKeys.merchantEntries,
    enabled,
    queryFn: async () => {
      const res = await api.get('/merchant/accounting/entries', { params: { page: 1, limit: 30 } });
      return unwrapResponse<LedgerEntriesResponse>(res.data);
    },
  });
}

export function useDriverAccountingSummary(enabled = true) {
  return useQuery({
    queryKey: accountingKeys.driverSummary,
    enabled,
    queryFn: async () => {
      const res = await api.get('/driver/accounting/summary');
      return unwrapResponse<DriverAccountingSummary>(res.data);
    },
  });
}

export function useDriverAccountingEntries(enabled = true) {
  return useQuery({
    queryKey: accountingKeys.driverEntries,
    enabled,
    queryFn: async () => {
      const res = await api.get('/driver/accounting/entries', { params: { page: 1, limit: 30 } });
      return unwrapResponse<LedgerEntriesResponse>(res.data);
    },
  });
}

export const ENTRY_TYPE_LABELS_AR: Record<string, string> = {
  cod_collected: 'تحصيل مبلغ شحنة',
  delivery_fee: 'أجرة التوصيل',
  return_fee: 'أجرة راجع',
  merchant_payout: 'استحصال دفعة للتاجر',
  cod_held: 'كاش مقبوض من الزبون',
  driver_cash_handover: 'تسليم كاش للصندوق',
  driver_commission: 'عمولة توصيل مستحقة',
  driver_payout: 'صرف عمولة للسائق',
  adjustment: 'تسوية يدوية',
  reversal: 'قيد عكسي',
};
