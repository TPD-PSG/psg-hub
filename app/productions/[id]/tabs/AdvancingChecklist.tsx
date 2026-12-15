"use client";
// The advancing checklist on a card on the Advancing board (14 Dec 2026). Rider sent and the contra lines
// tick themselves; the rest are ticked by hand. The team can add their own lines.
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { checklistItems, parseChecklist, progress, type Auto, type Checklist } from "@/lib/advancingChecklistCore";

const muted = { color: "var(--psg-muted)" };

export default function AdvancingChecklist({ tourStopId, productionId, auto, raw, onTicked }: { tourStopId?: number; productionId?: number; auto: Auto; raw?: string | null; onTicked?: (key: string, done: boolean) => void }) {
  const [open, setOpen] = useState(false);
  // Changes made here win until the board reloads with newer saved ones
  const [local, setLocal] = useState<{ from: string | null | undefined; c: Checklist } | null>(null);
  const c = local && local.from === raw ? local.c : parseChecklist(raw);
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState(false);
  const who = tourStopId ? { tourStopId } : { productionId };
  const items = checklistItems(c, auto);
  const p = progress(items);
  async function change(body: Record<string, unknown>) {
    setBusy(true);
    const r = await fetch("/api/advancing-checklist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...who, ...body }) }).catch(() => null);
    setBusy(false);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) { await alertDialog(j?.error ?? "Couldn't reach the Hub. Check your connection and try again."); return false; }
    setLocal({ from: raw, c: j as Checklist });
    if (typeof body.tick === "string") onTicked?.(body.tick, body.done !== false); // e.g. Contra settled moves the card (15 Dec 2026)
    return true;
  }
  return (
    <div className="mt-2" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <button type="button" onClick={() => setOpen(o => !o)} className="flex items-center gap-1 text-xs hover:text-white" style={{ color: p.done === p.of ? "#86efac" : "var(--psg-muted)" }} aria-expanded={open}>
        <span>{open ? "▾" : "▸"}</span><span>Checklist {p.done}/{p.of}</span>
      </button>
      {open && (
        <div className="mt-1.5 space-y-1" role="list" aria-label="Advancing checklist">
          {items.map(i => (
            <div key={i.key} role="listitem" className="flex items-start gap-1.5 text-xs">
              <input type="checkbox" className="mt-0.5" checked={i.done} disabled={busy || i.auto} aria-label={i.label}
                title={i.auto ? "Ticked from what's in the Hub" : i.tick ? `${i.tick.by ?? "Someone"}, ${new Date(i.tick.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : undefined}
                onChange={e => void change({ tick: i.key, done: e.target.checked })} />
              <span className="flex-1 min-w-0" style={{ color: i.done ? "var(--psg-muted)" : "white", textDecoration: i.done ? "line-through" : undefined }}>
                {i.label}{i.auto && <span style={muted}> (auto)</span>}
              </span>
              {i.custom && <button type="button" aria-label={`Remove ${i.label}`} className="text-red-400 hover:text-red-300" onClick={() => void change({ remove: i.key })}>✕</button>}
            </div>
          ))}
          <form className="flex gap-1 pt-1" onSubmit={async e => { e.preventDefault(); if (adding.trim() && await change({ add: adding })) setAdding(""); }}>
            <input value={adding} onChange={e => setAdding(e.target.value)} placeholder="Add a line" aria-label="Add a checklist line"
              className="flex-1 min-w-0 text-xs rounded px-1.5 py-1" style={{ backgroundColor: "rgba(255,255,255,0.07)", border: "1px solid var(--psg-card-border)", color: "white" }} />
            <button type="submit" disabled={busy || !adding.trim()} className="text-xs px-1.5 rounded disabled:opacity-50" style={{ color: "var(--psg-blue)" }}>Add</button>
          </form>
        </div>
      )}
    </div>
  );
}
