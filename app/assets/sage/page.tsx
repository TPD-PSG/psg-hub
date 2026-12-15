// Assets stage 10 (15 Dec 2026): kit bought on supplier bills, waiting to go on the register; Sage refs to
// add; book values read in from Sage.
import SageView from "./SageView";
import { AssetTabs } from "../ui";

export const metadata = { title: "Bought through Sage · PSG Hub" };

export default function SagePage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Bought through Sage</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>A supplier bill coded to a fixed-asset nominal (0020 Plant and machinery, 0030 Office equipment, 0040 Furniture and fixtures, 0050 Motor vehicles) shows here as a draft asset. The keepers add it to the register; Finance then puts the asset number on the Sage fixed asset. Cost and depreciation stay in Sage; book values are read back from Sage&apos;s Fixed Asset Register.</p>
      </div>
      <AssetTabs on="/assets/sage" />
      <SageView />
    </div>
  );
}
