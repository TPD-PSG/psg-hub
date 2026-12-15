// Assets stage 6 (15 Dec 2026): every paid tool, its renewal date and owner, and who has a seat.
import SoftwareView from "./SoftwareView";
import { AssetTabs } from "../ui";

export const metadata = { title: "Software and subscriptions · PSG Hub" };

export default function SoftwarePage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Software and subscriptions</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Every paid tool: which company pays, when it renews, who owns it and who has a seat. The owner is reminded in Waiting on you 30 days before it renews, and when a leaver&apos;s seat needs taking off. Costs show for Finance and directors.</p>
      </div>
      <AssetTabs on="/assets/software" />
      <SoftwareView />
    </div>
  );
}
