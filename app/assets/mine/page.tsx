// Assets stage 3 (15 Dec 2026): the company kit you have, and signing for anything new.
import MyKit from "./MyKit";
import { AssetTabs } from "../ui";

export const metadata = { title: "My kit · PSG Hub" };

export default function MyKitPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">My kit</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>The company laptops, phones, tools and other kit issued to you. Sign for anything new here, under the IT and equipment use policy.</p>
      </div>
      <AssetTabs on="/assets/mine" />
      <MyKit />
    </div>
  );
}
