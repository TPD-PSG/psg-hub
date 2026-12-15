// Storage, stage 4 (9 Dec 2026): every client item in storage (or out), to find one by code, name,
// client reference or client.
import StorageTabs from "../StorageTabs";
import ItemsList from "./ItemsList";

export const metadata = { title: "Storage items · PSG Hub" };

export default function ItemsPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Client items</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>Everything in the yard and Unit 2, with its QR code. Add an item from here or from its booking.</p>
      </div>
      <StorageTabs on="/storage/items" />
      <ItemsList />
    </div>
  );
}
