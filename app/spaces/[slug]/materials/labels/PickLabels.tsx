"use client";

// Pick which stock labels to print, on the labels page itself (16 Dec 2026, TWS: "can't select individual
// QR codes to print, have to print the full sheet"). Ticks build ?ids=…, keeping the section and sheet.
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { muted, btnSolid, btnLine, input } from "@/lib/twsUi";

type Item = { id: number; name: string; code: string | null; section: string };

export default function PickLabels({ items, picked, query }: { items: Item[]; picked: number[] | null; query: Record<string, string> }) {
  const router = useRouter();
  const [ticks, setTicks] = useState<Set<number>>(() => new Set(picked ?? []));
  const [find, setFind] = useState("");
  const shown = useMemo(() => {
    const t = find.trim().toLowerCase().replace(/^#/, "");
    return t ? items.filter(i => i.name.toLowerCase().includes(t) || (i.code ?? "").toLowerCase().includes(t)) : items;
  }, [items, find]);
  const go = (ids: number[] | null) => {
    const q = new URLSearchParams(query);
    if (ids?.length) q.set("ids", ids.join(",")); else q.delete("ids");
    router.push(`?${q}`);
  };
  const toggle = (id: number) => setTicks(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <details open={!picked} className="text-sm">
      <summary className="cursor-pointer font-bold" style={{ color: "var(--tws-accent-ink)" }}>Pick which labels to print{ticks.size ? ` (${ticks.size} ticked)` : ""}</summary>
      <div className="flex flex-col gap-2 pt-2 max-w-2xl">
        <div className="flex gap-2 flex-wrap items-center">
          <input aria-label="Find an item" value={find} onChange={e => setFind(e.target.value)} placeholder="Find by name or code" autoComplete="off" style={{ ...input, fontSize: 16, maxWidth: 260 }} />
          <button type="button" onClick={() => setTicks(s => new Set([...s, ...shown.map(i => i.id)]))} className="text-xs underline" style={muted}>Tick all shown</button>
          <button type="button" onClick={() => setTicks(new Set())} className="text-xs underline" style={muted}>Clear ticks</button>
        </div>
        <ul className="flex flex-col overflow-y-auto" style={{ maxHeight: "50vh", border: "1px solid var(--tws-line)", background: "var(--tws-ground)" }}>
          {shown.length === 0 ? <li className="p-3" style={muted}>Nothing matches.</li> : shown.map(i => (
            <li key={i.id} style={{ borderTop: "1px solid var(--tws-line-soft)" }}>
              <label className="flex gap-3 items-center px-3 py-2.5 cursor-pointer">
                <input type="checkbox" checked={ticks.has(i.id)} onChange={() => toggle(i.id)} style={{ width: 20, height: 20 }} />
                <span className="flex-1 min-w-0"><strong>{i.name}</strong> <span style={muted}>#{i.code} · {i.section}</span></span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex gap-2 flex-wrap">
          <button type="button" disabled={!ticks.size} onClick={() => go([...ticks])} style={ticks.size ? btnSolid : btnLine}>{ticks.size ? `Show just the ${ticks.size} ticked` : "Tick the labels you want"}</button>
          {picked && <button type="button" onClick={() => { setTicks(new Set()); go(null); }} style={btnLine}>Show all labels again</button>}
        </div>
      </div>
    </details>
  );
}
