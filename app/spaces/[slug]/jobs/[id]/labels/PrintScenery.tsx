"use client";
// Prints the scenery labels and notes them as printed (a piece's packaging needs its label printed).
import { useState } from "react";
import { btnSolid } from "@/lib/twsUi";

export default function PrintScenery({ jobId, pieceIds }: { jobId: number; pieceIds: number[] }) {
  const [done, setDone] = useState(false);
  async function go() {
    window.print();
    const r = await fetch(`/api/build-packages/${jobId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ printed: pieceIds }) }).catch(() => null);
    setDone(!!r?.ok);
  }
  return (
    <span className="flex gap-3 items-center flex-wrap">
      <button type="button" onClick={go} style={btnSolid} disabled={!pieceIds.length}>Print labels</button>
      {done && <span className="text-sm" style={{ color: "var(--tws-accent-ink)" }}>✓ Noted as printed</span>}
    </span>
  );
}
