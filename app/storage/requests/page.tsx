// Storage, stage 4 (9 Dec 2026): items clients have asked for out, soonest first.
import StorageTabs from "../StorageTabs";
import RequestsView from "./RequestsView";

export const metadata = { title: "Item requests · PSG Hub" };

export default function RequestsPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Item requests</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Items clients want out of storage. Load them out from the booking, or decline with a reason.</p>
      </div>
      <StorageTabs on="/storage/requests" />
      <RequestsView />
    </div>
  );
}
