// Assets (15 Dec 2026): add one asset; it gets the next number (A-1628 on, 16 Dec 2026).
import NewAsset from "./NewAsset";

export const metadata = { title: "Add an asset · PSG Hub" };

export default function NewAssetPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Add an asset</h1>
        <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>It gets the next asset number. Add photos and the receipt on its page after, and print its label.</p>
      </div>
      <NewAsset />
    </div>
  );
}
