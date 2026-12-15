// Assets stage 2 (15 Dec 2026): the checks each type of asset needs, and who keeps each company's register.
import Settings from "./Settings";
import { AssetTabs } from "../../ui";

export const metadata = { title: "Asset types and keepers · PSG Hub" };

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Types and keepers</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>The checks each type of asset gets, and how often. A new asset gets its type&apos;s checks; changing a type here adds new checks to that type&apos;s assets too.</p>
      </div>
      <AssetTabs on="/assets/checks/settings" />
      <Settings />
    </div>
  );
}
