// Assets stage 9 (15 Dec 2026): the yearly stock check, a scan-round by location on a phone.
import { Suspense } from "react";
import CountView from "./CountView";
import { AssetTabs } from "../ui";

export const metadata = { title: "Stock check · PSG Hub" };

export default function CountPage() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Stock check</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Once a year, before the March year end: walk round each location with a phone and scan every label. Anything not found is flagged to the keepers.</p>
      </div>
      <AssetTabs on="/assets/count" />
      <Suspense><CountView /></Suspense>
    </div>
  );
}
