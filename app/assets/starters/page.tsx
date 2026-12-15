// Assets stage 4 (15 Dec 2026): kit lists per role, kit set aside for new starters, and who has kit out.
import StartersView from "./StartersView";
import { AssetTabs } from "../ui";

export const metadata = { title: "Starters and leavers · Assets · PSG Hub" };

export default function StartersPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Starters and leavers</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Set kit aside for new starters from Recruitment before day one, then issue it on the day and they sign for it. A leaver can&apos;t be deactivated in Admin › Users while they still have company kit.</p>
      </div>
      <AssetTabs on="/assets/starters" />
      <StartersView />
    </div>
  );
}
