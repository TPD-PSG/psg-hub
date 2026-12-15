// Assets (15 Dec 2026): the register of company kit that isn't for hire, PSG and TWS.
import AssetList from "./AssetList";
import { AssetTabs } from "./ui";

export const metadata = { title: "Assets · PSG Hub" };

export default function AssetsPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Assets</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Company kit that isn&apos;t for hire: IT, workshop machines, power tools, office kit, PPE and vehicles, for PSG and TWS. None of it shows in Kit and stock, quotes or on the website.</p>
      </div>
      <AssetTabs on="/assets" />
      <AssetList />
    </div>
  );
}
