// Assets stage 8 (15 Dec 2026): company kit out on shows and other sites, scanned out and back, and
// moving items between Assets and Kit and stock.
import { Suspense } from "react";
import OutView from "./OutView";
import { AssetTabs } from "../ui";

export const metadata = { title: "Out on shows · PSG Hub" };

export default function OutPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Out on shows</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Scan our own kit out to a show or another site, and back at the get-out. It shows on the show&apos;s Close-down; anything not back by the get-out goes to the show&apos;s team in Waiting on you.</p>
      </div>
      <AssetTabs on="/assets/out" />
      <Suspense><OutView /></Suspense>
    </div>
  );
}
