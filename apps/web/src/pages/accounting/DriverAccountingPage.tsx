import { AccountStatementView } from "@/features/accounting/components/AccountStatementView";

export function DriverAccountingPage() {
  return <AccountStatementView mode="owner" ownerType="driver" />;
}
