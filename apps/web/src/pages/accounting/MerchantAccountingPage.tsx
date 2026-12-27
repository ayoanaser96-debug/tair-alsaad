import { AccountStatementView } from "@/features/accounting/components/AccountStatementView";

export function MerchantAccountingPage() {
  return <AccountStatementView mode="owner" ownerType="merchant" />;
}
