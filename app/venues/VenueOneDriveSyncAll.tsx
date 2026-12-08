"use client";
// Venues › Sync all now (8 Dec 2026, Toby): brings every linked venue's documents in from OneDrive straight
// away, a batch at a time, showing how far it's got. The background run does the same every 30 minutes.

import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";

type Batch = { total: number; done: number; synced: number; failed: number; changed: number; lastId: number; remaining: number };

export default function VenueOneDriveSyncAll({ onDone }: { onDone: () => void }) {
  const [progress, setProgress] = useState<string | null>(null);

  async function run() {
    let after = 0, synced = 0, failed = 0, changed = 0;
    setProgress("Syncing…");
    for (let round = 0; round < 100; round++) {
      const r = await fetch("/api/venues/onedrive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "syncAll", after }) }).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (!r?.ok || !j) { setProgress(null); await alertDialog(j?.error ?? "Couldn't sync the venues. Try again."); return; }
      const b = j as Batch;
      synced += b.synced; failed += b.failed; changed += b.changed; after = b.lastId;
      setProgress(`Syncing… ${b.done} of ${b.total}`);
      if (b.remaining === 0) {
        setProgress(null);
        onDone();
        await alertDialog(b.total === 0 ? "No venues are linked to a OneDrive folder yet (Venues › OneDrive folders)."
          : `${synced} venue${synced === 1 ? "" : "s"} synced, ${changed} file change${changed === 1 ? "" : "s"} brought in${failed ? `. ${failed} failed: see OneDrive folders` : ""}.`);
        return;
      }
    }
    setProgress(null);
  }

  return (
    <button onClick={run} disabled={!!progress} title="Bring every linked venue's documents in from OneDrive now"
      className="px-3 py-2 rounded text-sm font-medium disabled:opacity-70" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>
      {progress ?? "Sync all now"}
    </button>
  );
}
