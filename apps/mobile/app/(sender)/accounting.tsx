import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { formatIQD } from '@tayralsaad/utils';

import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { useTheme } from '@/lib/theme';
import {
  ENTRY_TYPE_LABELS_AR,
  useMerchantAccountingEntries,
  useMerchantAccountingSummary,
} from '@/queries/accounting';

export default function MerchantAccountingScreen() {
  const theme = useTheme();
  const summaryQ = useMerchantAccountingSummary();
  const entriesQ = useMerchantAccountingEntries();

  const refreshing = summaryQ.isRefetching || entriesQ.isRefetching;
  const onRefresh = () => {
    void summaryQ.refetch();
    void entriesQ.refetch();
  };

  const summary = summaryQ.data;
  const entries = entriesQ.data?.items ?? [];

  return (
    <Screen style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: theme.spacing.xxxl + 32 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.backBtn}>
            <AppText variant="bodyBold" color="primary">
              ← رجوع
            </AppText>
          </Pressable>
          <AppText variant="title">حسابات التاجر</AppText>
        </View>

        {summaryQ.isPending || !summary ? (
          <AppText variant="body" color="inkMuted" style={{ textAlign: 'center', marginTop: 24 }}>
            جاري تحميل كشف الحساب...
          </AppText>
        ) : (
          <>
            <View style={styles.grid}>
              <Card style={styles.kpiCard}>
                <AppText variant="caption" color="inkMuted">
                  الداخل (مبالغ الشحنات)
                </AppText>
                <AppText variant="title" style={{ marginTop: 6, color: '#059669' }}>
                  {formatIQD(summary.incomingIqd, 'ar')}
                </AppText>
              </Card>

              <Card style={styles.kpiCard}>
                <AppText variant="caption" color="inkMuted">
                  الطالع (أجور ومستحصلات)
                </AppText>
                <AppText variant="title" style={{ marginTop: 6, color: '#dc2626' }}>
                  {formatIQD(summary.outgoingIqd, 'ar')}
                </AppText>
              </Card>

              <Card style={[styles.kpiCard, styles.highlightCard]}>
                <AppText variant="caption" color="inkMuted">
                  الباقي لك الآن
                </AppText>
                <AppText variant="title" style={{ marginTop: 6, color: '#0B2545' }}>
                  {formatIQD(summary.remainingBalanceIqd, 'ar')}
                </AppText>
              </Card>

              <Card style={styles.kpiCard}>
                <AppText variant="caption" color="inkMuted">
                  الاستحصال الكامل
                </AppText>
                <AppText variant="title" style={{ marginTop: 6, color: '#2563eb' }}>
                  {formatIQD(summary.totalCollectedIqd, 'ar')}
                </AppText>
              </Card>
            </View>

            <Card style={styles.pendingCard}>
              <AppText variant="caption" color="inkMuted">
                شحنات قيد التوصيل ({summary.pendingInTransitCount} شحنة — غير داخلة بالرصيد المستحق)
              </AppText>
              <AppText variant="bodyBold" style={{ marginTop: 4, color: '#b45309' }}>
                {formatIQD(summary.pendingInTransitIqd, 'ar')}
              </AppText>
            </Card>
          </>
        )}

        <AppText variant="title" style={{ marginTop: 20, marginBottom: 10 }}>
          آخر الحركات المالية
        </AppText>

        <FlatList
          data={entries}
          keyExtractor={(item) => item.id}
          scrollEnabled={false}
          ListEmptyComponent={
            <AppText variant="caption" color="inkMuted" style={{ textAlign: 'center', paddingVertical: 20 }}>
              لا توجد قيود مالية مسجلة حتى الآن.
            </AppText>
          }
          renderItem={({ item }) => {
            const isCredit = item.direction === 'credit';
            return (
              <Card style={styles.entryCard}>
                <View style={styles.entryRow}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyBold">
                      {ENTRY_TYPE_LABELS_AR[item.entryType] ?? item.entryType}
                    </AppText>
                    {item.trackingNo ? (
                      <AppText variant="caption" color="inkMuted" style={{ marginTop: 2 }}>
                        شحنة: {item.trackingNo}
                      </AppText>
                    ) : null}
                    {item.note ? (
                      <AppText variant="caption" color="inkMuted" style={{ marginTop: 2 }}>
                        {item.note}
                      </AppText>
                    ) : null}
                  </View>
                  <AppText
                    variant="bodyBold"
                    style={{ color: isCredit ? '#059669' : '#dc2626' }}
                  >
                    {isCredit ? '+' : '-'}
                    {formatIQD(item.amountIqd, 'ar')}
                  </AppText>
                </View>
              </Card>
            );
          }}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  backBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    width: '48%',
    padding: 12,
  },
  highlightCard: {
    borderWidth: 1.5,
    borderColor: '#0B2545',
  },
  pendingCard: {
    marginTop: 10,
    padding: 12,
  },
  entryCard: {
    marginBottom: 8,
    padding: 12,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
});
