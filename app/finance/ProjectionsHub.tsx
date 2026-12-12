"use client";
// Finance › Projections stage 5 (13 Dec 2026): "What the Hub knows" under the weekly cash. Money due in and
// out (from Cash flow) and the weighted pipeline, by source and part, from this week to the year end, each
// with "Use these" to put it on a line (from this week on; earlier weeks kept). The bank balance (typed or
// from the Wise feed) against the projection, with a button to line the cash at the start up with it.
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";

type Source = {
  key: string; group: string; dir: "in" | "out"; partId: number; amounts: number[]; total: number;
  items: { date: string; label: string; amount: number; week: number; overdue: boolean }[]; more: number; lineId: number | null; onLine: number | null;
};
type Hub = {
  from: number | null; unassigned: number; fromWeek: string | null; parts: { id: number; name: string }[]; sources: Source[];
  bank: { nearStart: { amount: number; asOf: string } | null; now: { amount: number; asOf: string; week: number; projected: number; difference: number } | null };
};
type V = {
  id: number; canEdit: boolean; weeks: string[];
  settings: { openingBalance: number };
  lines: { id: number; name: string; dir: string; rule: string; part: { id: number; name: string } | null }[];
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const inp = "rounded px-2 py-1 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium";
const blue = { backgroundColor: "var(--psg-blue)" };
const whole = (n: number) => fmtMoney(n, { whole: true });

async function send(url: string, method: string, body: unknown): Promise<string | null> {
  const r = await fetch(url, { method, body: JSON.stringify(body) }).catch(() => null);
  if (r?.ok) return null;
  return (await r?.json().catch(() => null))?.error ?? "That didn't save. Try again.";
}

function SourceRow({ s, v, hub, onUsed }: { s: Source; v: V; hub: Hub; onUsed: () => Promise<void> }) {
  const lines = v.lines.filter(l => (l.dir === "in" ? "in" : "out") === s.dir);
  const guess = s.lineId ?? lines.find(l => l.part?.id === s.partId && l.name.toLowerCase().includes(s.group.split(" ")[0].toLowerCase()))?.id ?? "";
  const [lineId, setLineId] = useState<number | "">(guess);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const part = hub.parts.length > 1 ? hub.parts.find(p => p.id === s.partId)?.name : null;
  const onName = s.lineId ? v.lines.find(l => l.id === s.lineId)?.name : null;
  const target = lineId === "" ? null : v.lines.find(l => l.id === lineId);
  const use = async () => {
    if (lineId === "") return;
    setBusy(true); setErr("");
    const e = await send(`/api/finance/projections/versions/${v.id}/hub`, "POST", { key: s.key, lineId });
    setBusy(false);
    if (e) { setErr(e); return; }
    await onUsed();
  };
  const same = s.onLine != null && Math.abs(s.onLine - s.total) < 1;
  return (
    <>
      <tr className="border-t align-top" style={border}>
        <td className="px-3 py-2">
          <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="text-left text-white hover:underline">{s.group}{part && <span style={muted}> · {part}</span>}</button>
          <div className="text-xs" style={muted}>{s.items.length + s.more} {s.items.length + s.more === 1 ? "item" : "items"}{s.items.some(i => i.overdue) ? " · some overdue (counted this week)" : ""}</div>
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-white">{whole(s.total)}</td>
        <td className="px-3 py-2 text-xs">
          {onName && (same
            ? <span style={{ color: "#4ade80" }}>On {onName}</span>
            : <span style={{ color: "#fbbf24" }}>On {onName}: {whole(s.onLine ?? 0)} there from this week</span>)}
        </td>
        <td className="px-3 py-2">
          {v.canEdit && (
            <div className="flex flex-wrap gap-2 items-center justify-end">
              <select aria-label={`Line for ${s.group}${part ? ` (${part})` : ""}`} className={`${inp} max-w-[13rem]`} style={inpStyle} value={lineId} onChange={e => setLineId(e.target.value === "" ? "" : Number(e.target.value))}>
                <option value="">Choose a line…</option>
                {lines.map(l => <option key={l.id} value={l.id}>{l.name}{hub.parts.length > 1 && l.part ? ` · ${l.part.name}` : ""}</option>)}
              </select>
              <button type="button" disabled={busy || lineId === ""} onClick={() => void use()} className={`${btn} text-white disabled:opacity-50`} style={blue}>{busy ? "…" : "Use these"}</button>
            </div>
          )}
          {target && target.rule !== "typed" && <div className="text-xs text-right mt-1" style={muted}>{target.name} follows a rule: it becomes typed.</div>}
          {err && <p className="text-xs text-red-400 text-right mt-1" role="alert">{err}</p>}
        </td>
      </tr>
      {open && (
        <tr><td colSpan={4} className="px-3 pb-2">
          <table className="w-full text-xs">
            <tbody>
              {s.items.map((i, n) => (
                <tr key={n}>
                  <td className="py-0.5 pr-3 whitespace-nowrap" style={muted}>{fmtDate(i.date)}{i.overdue && <span style={{ color: "#fbbf24" }}> overdue</span>}</td>
                  <td className="py-0.5 pr-3">{i.label}</td>
                  <td className="py-0.5 pr-3 whitespace-nowrap" style={muted}>w/c {fmtDate(v.weeks[i.week])}</td>
                  <td className="py-0.5 text-right tabular-nums">{fmtMoney(i.amount)}</td>
                </tr>
              ))}
              {s.more > 0 && <tr><td colSpan={4} className="py-0.5" style={muted}>and {s.more} more</td></tr>}
            </tbody>
          </table>
        </td></tr>
      )}
    </>
  );
}

export function HubFigures({ v, onChanged }: { v: V; onChanged: () => Promise<void> }) {
  const [hub, setHub] = useState<Hub | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch(`/api/finance/projections/versions/${v.id}/hub`).then(async r => {
      if (!live) return;
      if (!r.ok) { setErr("Couldn't get the Hub's figures."); return; }
      setErr(""); setHub(await r.json());
    }).catch(() => live && setErr("Couldn't get the Hub's figures."));
    return () => { live = false; };
  }, [v]);
  const setOpening = async (amount: number) => {
    setBusy(true);
    const e = await send(`/api/finance/projections/versions/${v.id}`, "PATCH", { openingBalance: Math.round(amount * 100) / 100 });
    setBusy(false);
    if (e) { setErr(e); return; }
    await onChanged();
  };
  if (err) return <p className="text-sm text-red-400 rounded-lg border p-4" style={card}>{err}</p>;
  if (!hub) return <p className="text-sm rounded-lg border p-4" style={{ ...card, ...muted }}>Looking at what the Hub knows…</p>;
  const { bank } = hub;
  const ins = hub.sources.filter(s => s.dir === "in"), outs = hub.sources.filter(s => s.dir === "out");
  const section = (title: string, list: Source[]) => list.length ? (
    <>
      <tr><th scope="rowgroup" colSpan={4} className="px-3 pt-3 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide" style={muted}>{title}</th></tr>
      {list.map(s => <SourceRow key={s.key} s={s} v={v} hub={hub} onUsed={onChanged} />)}
    </>
  ) : null;

  return (
    <div className="rounded-lg border p-4 space-y-3" style={card}>
      <h3 className="text-white font-semibold">What the Hub knows</h3>

      <div className="text-sm space-y-2">
        {bank.nearStart && Math.abs(bank.nearStart.amount - v.settings.openingBalance) >= 1 && (
          <div className="flex flex-wrap items-center gap-3">
            <span>Bank balance on {fmtDate(bank.nearStart.asOf)}: <span className="text-white">{fmtMoney(bank.nearStart.amount)}</span><span style={muted}> (cash at the start is {fmtMoney(v.settings.openingBalance)})</span></span>
            {v.canEdit && <button type="button" disabled={busy} onClick={() => void setOpening(bank.nearStart!.amount)} className={`${btn} border`} style={{ ...border, ...muted }}>Use as cash at the start</button>}
          </div>
        )}
        {bank.now && (
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Bank on {fmtDate(bank.now.asOf)}: <span className="text-white">{fmtMoney(bank.now.amount)}</span>
              <span style={muted}>; the projection expected {fmtMoney(bank.now.projected)} at the start of that week</span>
              {Math.abs(bank.now.difference) >= 1 && <span style={{ color: bank.now.difference < 0 ? "#f87171" : "#4ade80" }}> ({bank.now.difference > 0 ? "+" : ""}{fmtMoney(bank.now.difference)})</span>}
            </span>
            {v.canEdit && Math.abs(bank.now.difference) >= 1 && (
              <button type="button" disabled={busy} onClick={() => void setOpening(v.settings.openingBalance + bank.now!.difference)} className={`${btn} border`} style={{ ...border, ...muted }}
                title="Changes the cash at the start by the difference, so the projection meets the bank in that week">Line the start up with the bank</button>
            )}
          </div>
        )}
        {!bank.nearStart && !bank.now && <p className="text-xs" style={muted}>No bank balance in the Hub for this company near these weeks (Cash flow or the Wise feed puts one in).</p>}
      </div>

      {hub.from == null
        ? <p className="text-sm" style={muted}>This year is over, so there&apos;s nothing still to come.</p>
        : hub.sources.length === 0
          ? <p className="text-sm" style={muted}>Nothing due in or out from w/c {fmtDate(hub.fromWeek!)} that the Hub knows of.</p>
          : (
            <>
              <p className="text-xs" style={muted}>
                From w/c {fmtDate(hub.fromWeek!)} to the end of the year: invoices, PM fees, hires, purchase orders, crew pay, show costs and regular items from Cash flow, and the weighted pipeline (deals with a close date, paid 30 days after, with VAT). Click a source to see what&apos;s in it.
                <strong className="font-normal text-white"> Use these</strong> replaces the line&apos;s figures from that week on with only what the Hub knows, which is usually less than the year will bring: it suits costs and income already booked. Earlier weeks stay as they are.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-xs" style={muted}>
                    <th scope="col" className="px-3 py-1.5 text-left font-medium">Source</th><th scope="col" className="px-3 py-1.5 text-right font-medium">To the year end</th>
                    <th scope="col" className="px-3 py-1.5 text-left font-medium">In this version</th><th scope="col"><span className="sr-only">Use</span></th>
                  </tr></thead>
                  <tbody>{section("Money in", ins)}{section("Money out", outs)}</tbody>
                </table>
              </div>
              {hub.unassigned > 0 && <p className="text-xs" style={muted}>{hub.unassigned} {hub.unassigned === 1 ? "item" : "items"} in the Hub have no company, so they aren&apos;t here: give them one on Cash flow.</p>}
            </>
          )}
    </div>
  );
}
