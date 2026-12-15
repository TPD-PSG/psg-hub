// Assets (15 Dec 2026): bring a whole list in from a spreadsheet.
import ImportView from "./ImportView";
import { AssetTabs } from "../ui";

export const metadata = { title: "Import assets · PSG Hub" };

export default function ImportPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Import assets</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Bring in an existing list from Excel or a CSV. You see every row first; nothing is added until you say so.</p>
      </div>
      <AssetTabs on="/assets/import" />
      <ImportView />
    </div>
  );
}
