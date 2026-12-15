// Assets stage 9 (15 Dec 2026): the insurance list for the insurer at renewal.
import InsuranceView from "./InsuranceView";
import { AssetTabs } from "../ui";

export const metadata = { title: "Insurance list · PSG Hub" };

export default function InsurancePage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Insurance list</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Everything we still hold, with its replacement value, for the insurer at renewal. Disposed, moved and lost or stolen kit is left off. Download it as a spreadsheet or a PDF.</p>
      </div>
      <AssetTabs on="/assets/insurance" />
      <InsuranceView />
    </div>
  );
}
