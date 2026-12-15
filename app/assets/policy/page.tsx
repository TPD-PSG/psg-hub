// Assets stage 3 (15 Dec 2026): the IT and equipment use policy people sign for kit under.
import PolicyView from "./PolicyView";
import { AssetTabs } from "../ui";

export const metadata = { title: "IT and equipment use policy · PSG Hub" };

export default function PolicyPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">IT and equipment use policy</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Everyone agrees to this when they sign for company kit. An admin can change it: each change is a new version, and each signature records the version it was signed under.</p>
      </div>
      <AssetTabs on="/assets/policy" />
      <PolicyView />
    </div>
  );
}
