import { useTranslation } from 'react-i18next';
import { FlatList, RefreshControl, ScrollView, Text, View } from 'react-native';
import { formatIQD } from '@tayralsaad/utils';
import i18next from 'i18next';

import { Screen } from '@/components/ui/Screen';
import {
  ENTRY_TYPE_LABELS_AR,
  useDriverAccountingEntries,
  useDriverAccountingSummary,
} from '@/queries/accounting';

function iqLocale(): 'ar' | 'en' {
  return i18next.language.startsWith('en') ? 'en' : 'ar';
}

export default function DriverEarningsScreen() {
  const { t } = useTranslation();
  const locale = iqLocale();

  const summaryQ = useDriverAccountingSummary();
  const entriesQ = useDriverAccountingEntries();

  const refreshing = summaryQ.isRefetching || entriesQ.isRefetching;
  const onRefresh = () => {
    void summaryQ.refetch();
    void entriesQ.refetch();
  };

  const summary = summaryQ.data;
  const entries = entriesQ.data?.items ?? [];

  return (
    <Screen className="px-5 pt-6">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 110 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text className="mb-5 text-xl font-bold text-ink">الحسابات والذمة المالية</Text>

        {summaryQ.isPending || !summary ? (
          <Text className="text-inkSoft">{t('common.loading')}</Text>
        ) : (
          <>
            {/* SECTION 1: CASH CUSTODY (COD BUCKET) */}
            <Text className="mb-2 text-sm font-bold text-ink">ذمة الكاش (مبالغ الزبائن)</Text>
            <View className="mb-5 rounded-2xl border border-amber-300 bg-amber-50/70 p-4">
              <Text className="text-xs text-inkSoft">الباقي بذمتك للتسليم للصندوق الآن</Text>
              <Text className="mt-1 text-2xl font-bold text-amber-800">
                {formatIQD(summary.codRemainingOwedIqd, locale)}
              </Text>
              <View className="mt-3 flex-row justify-between border-t border-amber-200 pt-3">
                <View>
                  <Text className="text-xs text-inkSoft">مقبوض من الزبائن</Text>
                  <Text className="mt-1 text-sm font-semibold text-ink">
                    {formatIQD(summary.codCollectedIqd, locale)}
                  </Text>
                </View>
                <View>
                  <Text className="text-xs text-inkSoft">مسلّم للصندوق</Text>
                  <Text className="mt-1 text-sm font-semibold text-emerald-700">
                    {formatIQD(summary.codHandedOverIqd, locale)}
                  </Text>
                </View>
              </View>
            </View>

            {/* SECTION 2: COMMISSIONS BUCKET */}
            <Text className="mb-2 text-sm font-bold text-ink">استحصال العمولات (أرباحك)</Text>
            <View className="mb-6 rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4">
              <Text className="text-xs text-inkSoft">الباقي من عمولاتك المستحقة</Text>
              <Text className="mt-1 text-2xl font-bold text-emerald-800">
                {formatIQD(summary.commissionRemainingIqd, locale)}
              </Text>
              <View className="mt-3 flex-row justify-between border-t border-emerald-200 pt-3">
                <View>
                  <Text className="text-xs text-inkSoft">إجمالي العمولة المستحقة</Text>
                  <Text className="mt-1 text-sm font-semibold text-ink">
                    {formatIQD(summary.commissionEarnedIqd, locale)}
                  </Text>
                </View>
                <View>
                  <Text className="text-xs text-inkSoft">المستلَم فعلياً</Text>
                  <Text className="mt-1 text-sm font-semibold text-blue-700">
                    {formatIQD(summary.commissionPaidIqd, locale)}
                  </Text>
                </View>
              </View>
            </View>
          </>
        )}

        <Text className="mb-3 text-base font-bold text-ink">آخر القيود المالية</Text>
        <FlatList
          data={entries}
          keyExtractor={(r) => r.id}
          scrollEnabled={false}
          renderItem={({ item }) => {
            const label = ENTRY_TYPE_LABELS_AR[item.entryType] ?? item.entryType;
            const bucketLabel = item.bucket === 'cod' ? 'ذمة كاش' : 'عمولة';
            return (
              <View className="mb-3 flex-row items-center justify-between rounded-xl border border-border bg-surface px-4 py-3">
                <View className="flex-1 pe-3">
                  <Text className="font-semibold text-ink">{label}</Text>
                  <Text className="mt-1 text-xs text-inkSoft">
                    {bucketLabel}
                    {item.trackingNo ? ` · ${item.trackingNo}` : ''}
                  </Text>
                </View>
                <Text
                  className={`font-bold ${item.direction === 'credit' ? 'text-emerald-700' : 'text-red-700'}`}
                >
                  {item.direction === 'credit' ? '+' : '-'}
                  {formatIQD(item.amountIqd, locale)}
                </Text>
              </View>
            );
          }}
          ListEmptyComponent={
            <Text className="py-8 text-center text-sm text-inkSoft">لا توجد قيود مسجلة حتى الآن.</Text>
          }
        />
      </ScrollView>
    </Screen>
  );
}
