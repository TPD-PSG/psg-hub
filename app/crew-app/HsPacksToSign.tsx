"use client";

// Group H&S stage 7 part 2 (12 Dec 2026): show H&S packs waiting for this crew member to read and sign, on
// the crew app's home. Nothing shows when there are none.
import { useEffect, useState } from "react";
import Link from "next/link";
import { crewUi } from "./CrewAppShell";

type Pack = { packId: number; show: string; signedAt: string | null };

export default function HsPacksToSign() {
  const [packs, setPacks] = useState<Pack[]>([]);
  useEffect(() => { fetch("/api/crew-app/hs-packs").then(r => (r.ok ? r.json() : { packs: [] })).then(j => setPacks((j.packs ?? []).filter((p: Pack) => !p.signedAt))).catch(() => {}); }, []);
  if (!packs.length) return null;
  return (
    <section aria-label="H&S to read and sign" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={crewUi.label}>H&amp;S to read and sign</p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        {packs.map(p => (
          <li key={p.packId} style={crewUi.card}>
            <Link href={`/crew-app/hs-pack/${p.packId}`} style={{ color: crewUi.navy, fontWeight: 700 }}>{p.show}: H&amp;S pack</Link>
            <p style={{ margin: "4px 0 0", fontSize: 14, ...crewUi.muted }}>Read it and sign before you start on the show.</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
