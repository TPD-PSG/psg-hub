"use client";

// Replacing TeamTrack, switch-over (7 Dec 2026). The checklist (who ticked each and when), then the
// next crew pay day's pay run as the Hub works it out, person by person, to tick off against TeamTrack
// by hand: "Matches" or "Different" with what's different. Pay shows for admins and Finance only.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { fmtDate } from "@/lib/format";
import { useCrewHref } from "@/components/CrewBase";

type Item = { key: string; label: string; href: string | null; hint: string | null; done: { at: string; by: string } | null };
type Row = { key: string; name: string; made: string | null; days: number | null; lines: string[]; total: number; problems: string[]; tick: { at: string; by: string; ok?: boolean; note?: string | null } | null };
type PayDay = { payDay: string; shiftsFrom: string; shiftsTo: string; moved: boolean };
type Compare = { payDay: PayDay; rows: Row[]; waitingDays: number; checked: number; differ: number; total: number; payDays?: PayDay[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function SwitchOverView() {
  const h = useCrewHref();
  const [items, setItems] = useState<Item[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [cmp, setCmp] = useState<Compare | null>(null);
  const [payDays, setPayDays] = useState<PayDay[]>([]);
  const [cmpError, setCmpError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [differ, setDiffer] = useState<{ key: string; note: string } | null>(null);

  useEffect(() => {
    fetch("/api/crew/switch-over").then(r => r.json()).then(d => { if (d.items) { setItems(d.items); setCanEdit(!!d.canEdit); } else setError(d.error ?? "The checklist didn't load."); }).catch(() => setError("The checklist didn't load."));
  }, []);
  const loadCompare = useCallback((payDay?: string) => {
    fetch(`/api/crew/switch-over/compare${payDay ? `?payDay=${payDay}` : ""}`).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setCmpError(d.error ?? "The pay run didn't load.");
      setCmp(d); if (d.payDays) setPayDays(d.payDays); setCmpError("");
    }).catch(() => setCmpError("The pay run didn't load."));
  }, []);
  useEffect(() => { loadCompare(); }, [loadCompare]);

  async function tick(key: string, done: boolean) {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/crew/switch-over", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, done }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setItems(d.items); else setError(d.error ?? "That didn't save.");
    } finally { setBusy(false); }
  }
  async function mark(key: string, body: Record<string, unknown>) {
    if (!cmp) return;
    setBusy(true); setCmpError("");
    try {
      const r = await fetch("/api/crew/switch-over/compare", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payDay: cmp.payDay.payDay, key, ...body }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setCmp(d); setDiffer(null); } else setCmpError(d.error ?? "That didn't save.");
    } finally { setBusy(false); }
  }

  const doneCount = items?.filter(i => i.done).length ?? 0;
  return (
    <div className="space-y-6 max-w-5xl">
      <Link href={h("/crew")} className="text-sm text-blue-400 hover:text-blue-300">← Crew</Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Switch off TeamTrack</h1>
        <p className="text-sm" style={muted}>Run one crew pay day in both TeamTrack and the Hub, tick each person off below, then switch TeamTrack off. Keep TeamTrack running until every line matches.</p>
      </div>

      <section className="rounded-lg border p-4 space-y-3" style={card} aria-labelledby="checklist">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 id="checklist" className="font-semibold text-white">Checklist</h2>
          {items && <span className="text-sm" style={muted}>{doneCount} of {items.length} done</span>}
        </div>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        {!items ? <p className="text-sm" style={muted}>Loading…</p> : (
          <ul className="space-y-2">
            {items.map(i => (
              <li key={i.key} className="flex items-start gap-3">
                <input type="checkbox" className="mt-1" checked={!!i.done} disabled={!canEdit || busy} onChange={e => tick(i.key, e.target.checked)} aria-label={i.label} />
                <div className="min-w-0 text-sm">
                  <span className={i.done ? "text-gray-400 line-through" : "text-white"}>{i.label}</span>
                  {i.href && <> <Link href={i.href.startsWith("#") ? i.href : h(i.href)} className="text-blue-400 hover:text-blue-300 text-xs">{i.href.startsWith("#") ? "below" : "open"} →</Link></>}
                  <div className="text-xs" style={muted}>
                    {i.hint}{i.hint && i.done ? " · " : ""}{i.done && `Ticked by ${i.done.by}, ${when(i.done.at)}`}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="compare" className="rounded-lg border p-4 space-y-3" style={card} aria-labelledby="compare-h">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 id="compare-h" className="font-semibold text-white">Side-by-side pay run</h2>
          {payDays.length > 0 && cmp && (
            <label className="text-sm flex items-center gap-2" style={muted}>Crew pay day
              <select value={cmp.payDay.payDay} onChange={e => { setCmp(null); loadCompare(e.target.value); }} className="rounded px-2 py-1 text-sm text-white border" style={field}>
                {payDays.map(p => <option key={p.payDay} value={p.payDay}>{fmtDate(p.payDay)}</option>)}
              </select>
            </label>
          )}
        </div>
        {cmpError && <p role="alert" className="text-sm text-red-300">{cmpError}</p>}
        {!cmp && !cmpError && <p className="text-sm" style={muted}>Loading…</p>}
        {cmp && (
          <>
            <p className="text-sm" style={muted}>
              Shifts worked up to {fmtDate(cmp.payDay.shiftsTo)}, paid {fmtDate(cmp.payDay.payDay)}{cmp.payDay.moved ? " (moved for a bank holiday)" : ""}. This is what the Hub will pay crew on self-bills. Check each person against TeamTrack&apos;s pay run for the same date.
            </p>
            <div className="flex gap-3 flex-wrap text-sm">
              <span className="px-2 py-1 rounded bg-white/10 text-white">{cmp.checked} of {cmp.rows.length} checked</span>
              {cmp.differ > 0 && <span className="px-2 py-1 rounded bg-red-900/50 text-red-200">{cmp.differ} different</span>}
              <span className="px-2 py-1 rounded bg-white/10 text-white">Hub total {gbp(cmp.total)}</span>
              {cmp.waitingDays > 0 && <span className="px-2 py-1 rounded bg-yellow-900/50 text-yellow-200">{cmp.waitingDays} worked {cmp.waitingDays === 1 ? "day isn't" : "days aren't"} confirmed yet, so not in this run</span>}
            </div>
            {cmp.rows.length === 0 ? <p className="text-sm" style={muted}>Nobody is due pay for this pay day in the Hub yet. Enter the bookings and confirm worked times first.</p> : (
              <ul className="divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
                {cmp.rows.map(r => (
                  <li key={r.key} className="py-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0">
                        <div className="text-white font-medium">{r.name} <span className="font-normal text-sm" style={muted}>{r.made ? `self-bill ${r.made} made` : `${r.days} day${r.days === 1 ? "" : "s"}`}</span></div>
                        <div className="text-sm text-white">{gbp(r.total)}</div>
                        {r.problems.map(p => <div key={p} className="text-xs text-yellow-300">{p}</div>)}
                        {r.lines.length > 0 && <button type="button" onClick={() => setOpen(o => ({ ...o, [r.key]: !o[r.key] }))} className="text-xs text-blue-400 hover:text-blue-300">{open[r.key] ? "Hide" : "Show"} each day</button>}
                        {open[r.key] && <ul className="mt-1 space-y-0.5 text-xs" style={muted}>{r.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
                      </div>
                      <div className="text-sm text-right space-y-1">
                        {r.tick ? (
                          <>
                            <div className={r.tick.ok ? "text-green-300" : "text-red-300"}>{r.tick.ok ? "✓ Matches TeamTrack" : "✗ Different"}</div>
                            {r.tick.note && <div className="text-xs text-red-200 max-w-xs">{r.tick.note}</div>}
                            <div className="text-xs" style={muted}>{r.tick.by}, {when(r.tick.at)}</div>
                            <button disabled={busy} onClick={() => mark(r.key, { clear: true })} className="text-xs" style={muted}>Undo</button>
                          </>
                        ) : differ?.key === r.key ? (
                          <form className="flex flex-col gap-1 items-end" onSubmit={e => { e.preventDefault(); mark(r.key, { ok: false, note: differ.note }); }}>
                            <input autoFocus aria-label={`What's different for ${r.name}`} value={differ.note} maxLength={300} onChange={e => setDiffer({ key: r.key, note: e.target.value })} placeholder="e.g. TeamTrack has 2 more hours on Tue" className="rounded px-2 py-1 text-sm text-white border w-64 max-w-full" style={field} />
                            <div className="flex gap-2"><button disabled={busy || !differ.note.trim()} className="px-2 py-1 rounded text-xs text-white bg-red-700 disabled:opacity-50">Save</button><button type="button" onClick={() => setDiffer(null)} className="text-xs" style={muted}>Cancel</button></div>
                          </form>
                        ) : (
                          <div className="flex gap-2">
                            <button disabled={busy} onClick={() => mark(r.key, { ok: true })} className="px-2 py-1 rounded text-xs text-white bg-green-700 hover:bg-green-600 disabled:opacity-50">Matches</button>
                            <button disabled={busy} onClick={() => setDiffer({ key: r.key, note: "" })} className="px-2 py-1 rounded text-xs text-white border border-red-500/60 hover:bg-red-900/40 disabled:opacity-50">Different</button>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs" style={muted}>Also check anyone TeamTrack pays who isn&apos;t listed here: they may be missing a booking or confirmed times in the Hub. Freelancers invoice against their POs, so they aren&apos;t in this run.</p>
          </>
        )}
      </section>
    </div>
  );
}
