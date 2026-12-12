"use client";
// Finance › Invoices › TWS (12 Dec 2026, Toby): TWS builds a workshop manager has flagged to invoice.
// A build's invoices come together (staged payments, or one for upfront or after) and go out together,
// each due on its own date. Finance make the drafts (one button for the build), then check, number and
// send them in Sales on TWS's own invoice template; numbering one ticks it off here.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { inp, inpStyle } from "./financeTypes";

type Flag = {
  id: number; kind: "tws_invoice"; status: "open" | "done"; party: string; description: string; netAmount: number; vatAmount: number;
  dueDate: string | null; details: string | null; reference: string | null; flaggedAt: string; doneAt: string | null;
  entity: { id: number; name: string; slug: string }; job: { id: number; number: string; title: string } | null;
  jobPayment: { label: string; sortOrder: number } | null;
  salesInvoice: { id: number; number: string | null; status: string } | null;
  flaggedBy: { name: string } | null; doneBy: { name: string } | null;
};

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const muted = { color: "var(--psg-muted)" } as const;
const card = { borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)" } as const;

export default function TwsFlagsTab() {
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const [show, setShow] = useState<"open" | "done">("open");
  const [refs, setRefs] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/finance/rentals-flags?tws=1");
    setFlags(r.ok ? await r.json() : []);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads when the tab is opened; state is set after the fetch
  useEffect(() => { load(); }, [load]);

  async function patch(f: Flag, body: Record<string, unknown>) {
    const r = await fetch(`/api/finance/rentals-flags/${f.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(j.error ?? "That didn't work. Try again."); return false; }
    setFlags(fs => (fs ?? []).map(x => (x.id === f.id ? j : x)));
    return true;
  }
  // All of a build's drafts at once: they go out together
  async function makeAll(key: string, fs: Flag[]) {
    setBusy(key);
    try { for (const f of fs) if (!(await patch(f, { draft: true }))) break; } finally { setBusy(null); }
  }
  async function one(f: Flag, body: Record<string, unknown>) {
    setBusy(`f${f.id}`);
    try { await patch(f, body); } finally { setBusy(null); }
  }

  if (!flags) return <p className="text-sm" style={muted}>Loading…</p>;
  const shown = flags.filter(f => f.status === show);
  const open = flags.filter(f => f.status === "open");
  // One card per build, its invoices in order
  const builds = new Map<string, Flag[]>();
  for (const f of shown) {
    const k = f.job ? `j${f.job.id}` : `f${f.id}`;
    builds.set(k, [...(builds.get(k) ?? []), f]);
  }
  for (const fs of builds.values()) fs.sort((a, b) => (a.jobPayment?.sortOrder ?? 0) - (b.jobPayment?.sortOrder ?? 0));
  const sum = (fs: Flag[]) => fs.reduce((s, f) => s + f.netAmount + f.vatAmount, 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <p className="text-sm font-semibold text-white">Flagged by TWS</p>
          <p className="text-xs mt-0.5" style={muted}>
            {new Set(open.map(f => f.job?.id)).size} build{new Set(open.map(f => f.job?.id)).size === 1 ? "" : "s"} to invoice ({gbp(sum(open))} with VAT). A build&apos;s invoices go out together, each due on its own date:
            press Make the draft sales invoices, then check, number and send them in Sales. They print on TWS&apos;s own invoice, with its details and logo.
          </p>
        </div>
        <div className="flex gap-1">
          {(["open", "done"] as const).map(s => (
            <button key={s} type="button" onClick={() => setShow(s)} className="px-3 py-1 rounded text-xs" style={{ backgroundColor: show === s ? "rgba(255,255,255,0.1)" : "transparent", color: "var(--psg-muted)" }}>{s === "open" ? "To do" : "Done"}</button>
          ))}
        </div>
      </div>
      {!builds.size && <p className="text-xs" style={muted}>Nothing here.</p>}
      <ul className="space-y-3">
        {[...builds.entries()].map(([key, fs]) => {
          const first = fs[0];
          const toMake = fs.filter(f => f.status === "open" && !f.salesInvoice);
          return (
            <li key={key} className="rounded-lg border p-3 flex flex-col gap-2" style={card}>
              <div className="flex gap-3 flex-wrap items-baseline justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{first.party} <span className="font-normal text-xs" style={muted}>· {fs.length} invoice{fs.length === 1 ? "" : "s"}</span></p>
                  <p className="text-sm" style={{ color: "var(--psg-text, #e5e7eb)" }}>{first.job ? `${first.job.number}: ${first.job.title}` : first.description}</p>
                </div>
                <p className="text-sm font-semibold text-white">{gbp(fs.reduce((s, f) => s + f.netAmount, 0))} <span className="font-normal text-xs" style={muted}>+ VAT</span></p>
              </div>
              <p className="text-xs" style={muted}>
                {first.entity.name} · {first.job ? <Link href={`/spaces/${first.entity.slug}/jobs/${first.job.id}`} className="underline">the build</Link> : null} · flagged {fmtDate(first.flaggedAt)}{first.flaggedBy ? ` by ${first.flaggedBy.name}` : ""}
              </p>
              {toMake.length > 0 && (
                <div>
                  <button type="button" disabled={busy === key} onClick={() => makeAll(key, toMake)} className="text-sm px-3 py-1.5 rounded font-medium text-white hover:opacity-90" style={{ backgroundColor: "var(--psg-blue)" }}>
                    {busy === key ? "Making…" : `Make the draft sales invoice${toMake.length === 1 ? "" : `s (${toMake.length})`}`}
                  </button>
                </div>
              )}
              <ul className="flex flex-col gap-2">
                {fs.map(f => (
                  <li key={f.id} className="rounded border p-2 flex flex-col gap-1.5" style={{ borderColor: "var(--psg-card-border)" }}>
                    <div className="flex gap-3 flex-wrap items-baseline justify-between">
                      <p className="text-sm text-white">{f.jobPayment?.label ?? f.description}</p>
                      <p className="text-sm text-white">{gbp(f.netAmount)}<span className="text-xs" style={muted}> + {gbp(f.vatAmount)} VAT{f.dueDate ? ` · due ${fmtDate(f.dueDate)}` : ""}</span></p>
                    </div>
                    {f.salesInvoice && (
                      <p className="text-xs">
                        <Link href={`/finance?tab=sales&q=${encodeURIComponent(f.job?.number ?? "")}`} className="underline" style={{ color: "var(--psg-blue-light, #93c5fd)" }}>
                          {f.salesInvoice.number ? `Sales invoice ${f.salesInvoice.number}` : "Draft sales invoice ready"}
                        </Link>
                        <span style={muted}>{f.salesInvoice.number ? "" : " · check, number and send it in Sales"}</span>
                      </p>
                    )}
                    {f.status === "open" ? (
                      <div className="flex gap-2 flex-wrap items-center">
                        <label className="sr-only" htmlFor={`ref-${f.id}`}>Invoice number</label>
                        <input id={`ref-${f.id}`} className={inp} style={{ ...inpStyle, width: 200 }} maxLength={100} placeholder="Sage invoice no. (optional)"
                          value={refs[f.id] ?? ""} onChange={e => setRefs(r => ({ ...r, [f.id]: e.target.value }))} />
                        <button type="button" disabled={busy === `f${f.id}`} onClick={() => one(f, { status: "done", reference: refs[f.id] ?? "" })} className="text-xs underline" style={muted}>Mark invoiced</button>
                      </div>
                    ) : (
                      <p className="text-xs" style={muted}>
                        Done {f.doneAt ? fmtDate(f.doneAt) : ""}{f.doneBy ? ` by ${f.doneBy.name}` : ""}{f.reference ? ` · ref ${f.reference}` : ""}{" "}
                        <button type="button" disabled={busy === `f${f.id}`} onClick={() => one(f, { status: "open" })} className="underline">Open it again</button>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
