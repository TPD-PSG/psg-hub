"use client";
// Duplicate check (14 Dec 2026): pairs that look like the same venue, supplier or contact, with why. Open
// each to compare and fix by hand; "Not the same" stops a pair showing. Nothing is merged or deleted here
// (venues are shared with the other apps). Clients have their own tidy page with merging.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";

type Side = { id: number; name: string; line: string; href: string };
type Pair = { why: string; a: Side; b: Side };
type Kind = "venues" | "suppliers" | "contacts";
const LABEL: Record<Kind, string> = { venues: "Venues", suppliers: "Suppliers", contacts: "Contacts" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };

export default function LookAlikesView({ start }: { start: Kind }) {
  const [kind, setKind] = useState<Kind>(start);
  const [pairs, setPairs] = useState<Pair[] | null>(null);
  const load = useCallback(async (k: Kind) => {
    setPairs(null);
    const r = await fetch(`/api/look-alikes?kind=${k}`).catch(() => null);
    const j = r?.ok ? await r.json() : null;
    setPairs(Array.isArray(j?.pairs) ? j.pairs : []);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list for the tab shown
  useEffect(() => { void load(kind); }, [kind, load]);

  async function notSame(p: Pair) {
    const r = await fetch("/api/look-alikes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, aId: p.a.id, bId: p.b.id }) });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't save that"); return; }
    setPairs(ps => (ps ?? []).filter(x => x !== p));
  }

  const side = (s: Side) => (
    <Link href={s.href} className="flex-1 min-w-0 rounded border px-3 py-2 hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)" }}>
      <div className="text-sm text-white truncate">{s.name}</div>
      {s.line && <div className="text-xs truncate" style={muted}>{s.line}</div>}
    </Link>
  );

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-white mb-1">Look-alikes</h1>
      <p className="text-sm mb-4" style={muted}>
        Records that look like the same one. Open each to check, then fix or remove the spare by hand. If they really are different, press Not the same and the pair stops showing.
        For clients, use <Link href="/clients/tidy" className="underline">Tidy clients</Link>, which can merge them.
      </p>
      <div className="flex gap-2 mb-4" role="tablist">
        {(Object.keys(LABEL) as Kind[]).map(k => (
          <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className="text-sm px-3 py-1.5 rounded border"
            style={kind === k ? { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "white" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{LABEL[k]}</button>
        ))}
      </div>
      <div className="rounded-xl border p-4" style={card}>
        {pairs === null ? <p className="text-sm" style={muted}>Checking…</p>
          : pairs.length === 0 ? <p className="text-sm" style={muted}>No look-alike {LABEL[kind].toLowerCase()} found.</p>
          : (
            <div className="flex flex-col gap-3">
              <p className="text-xs" style={muted}>{pairs.length}{pairs.length >= 300 ? "+" : ""} {pairs.length === 1 ? "pair" : "pairs"} to check</p>
              {pairs.map(p => (
                <div key={`${p.a.id}:${p.b.id}`} className="flex flex-col gap-1.5 pb-3 border-b last:border-0" style={{ borderColor: "var(--psg-card-border)" }}>
                  <div className="text-xs" style={{ color: "#fbbf24" }}>{p.why[0].toUpperCase() + p.why.slice(1)}</div>
                  <div className="flex flex-col sm:flex-row gap-2 sm:items-stretch">
                    {side(p.a)}{side(p.b)}
                    <button onClick={() => void notSame(p)} className="text-xs px-3 py-1.5 rounded border hover:bg-white/5 shrink-0" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Not the same</button>
                  </div>
                </div>
              ))}
            </div>
          )}
      </div>
    </div>
  );
}
