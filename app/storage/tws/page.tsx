// Storage, stage 6 (10 Dec 2026): TWS asking for storage. Approve (booked and recharged to TWS), offer another space, or decline.
import StorageTabs from "../StorageTabs";
import TwsRequestsView from "./TwsRequestsView";

export const metadata = { title: "TWS requests · PSG Hub" };

export default function TwsRequestsPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">TWS requests</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>The workshop asking for a container or an inside bay. Approving books it, puts it on the map and recharges it to TWS in the monthly run.</p>
      </div>
      <StorageTabs on="/storage/tws" />
      <TwsRequestsView />
    </div>
  );
}
