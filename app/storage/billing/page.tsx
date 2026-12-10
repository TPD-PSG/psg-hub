// Storage, stage 5 (10 Dec 2026): the monthly billing run to Finance.
import StorageTabs from "../StorageTabs";
import BillingView from "./BillingView";

export const metadata = { title: "Storage billing run · PSG Hub" };

export default function BillingPage() {
  return (
    <div className="flex flex-col gap-5">
      <StorageTabs on="/storage/billing" />
      <BillingView />
    </div>
  );
}
