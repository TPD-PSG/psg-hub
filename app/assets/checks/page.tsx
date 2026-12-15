// Assets stage 2 (15 Dec 2026): every check on company kit, worst first: failed, overdue, due soon.
import ChecksDue from "./ChecksDue";
import { AssetTabs } from "../ui";

export const metadata = { title: "Asset checks due · PSG Hub" };

export default function ChecksDuePage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Checks due</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>PAT tests, services, guard and lifting checks on company kit. Overdue and failed ones go to each company&apos;s keepers in Waiting on you, and show in Health and safety › Inspections and checks.</p>
      </div>
      <AssetTabs on="/assets/checks" />
      <ChecksDue />
    </div>
  );
}
