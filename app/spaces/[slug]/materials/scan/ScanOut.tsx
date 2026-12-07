"use client";

// Scan out to a build (8 Dec 2026, Toby): pick the build, scan each item's QR label (a handheld scanner
// or the phone's camera), set how many, then book them all out at once. "Back in" returns them instead.
import { useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import type { SpaceTheme } from "@/lib/spaces";
import type { MaterialsData } from "../Materials";
import ScanBox from "@/components/stock/ScanBox";
import { card, h2, muted, link, btnSolid, input, label as lbl, pageHeader } from "@/lib/twsUi";

type Item = MaterialsData["items"][number];
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export default function ScanOut({ space, jobs, items, startJob }: { space: SpaceTheme; jobs: MaterialsData["jobs"]; items: Item[]; startJob: string }) {
  const base = `/spaces/${space.slug}`;
  const [jobId, setJobId] = useState(jobs.some(j => String(j.id) === startJob) ? startJob : "");
  const [kind, setKind] = useState<"book_out" | "return">("book_out");
  const [lines, setLines] = useState<{ item: Item; quantity: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [stock, setStock] = useState(() => new Map(items.map(i => [i.id, i.quantity])));

  const add = (item: Item) => {
    setDone(null);
    setLines(ls => {
      const at = ls.findIndex(l => l.item.id === item.id);
      if (at < 0) return [{ item, quantity: "1" }, ...ls];
      const copy = [...ls]; copy[at] = { ...copy[at], quantity: String((Number(copy[at].quantity) || 0) + 1) }; return copy;
    });
  };
  async function send() {
    if (!jobId) return alertDialog("Pick the build first");
    setBusy(true);
    try {
      const r = await fetch(`/api/spaces/${space.slug}/materials/scan-out`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId: Number(jobId), kind, lines: lines.map(l => ({ itemId: l.item.id, quantity: Number(l.quantity) })) }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't work");
      setStock(m => { const n = new Map(m); for (const l of lines) n.set(l.item.id, (n.get(l.item.id) ?? 0) + (kind === "book_out" ? -1 : 1) * Number(l.quantity)); return n; });
      setDone(`${kind === "book_out" ? "Booked out" : "Returned"} ${x.lines} item${x.lines === 1 ? "" : "s"} ${kind === "book_out" ? "to" : "from"} ${x.job.number} ${x.job.title}${x.value ? `: £${x.value.toFixed(2)} of stock` : ""}.`);
      setLines([]);
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  const job = jobs.find(j => String(j.id) === jobId);
  const fromJob = jobs.find(j => String(j.id) === startJob); // came from the build's page (8 Dec 2026)

  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-3">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › <Link href={`${base}/materials`} style={{ color: "var(--tws-accent-ink)" }}>Materials &amp; kit</Link> › Scan out</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Scan out to a build</h1>
        {fromJob && <Link href={`${base}/jobs/${fromJob.id}`} className="text-sm" style={link}>← Back to {fromJob.number} {fromJob.title}</Link>}
        <p className="text-sm max-w-3xl" style={{ ...muted, margin: 0 }}>Pick the build, then scan each item&apos;s QR label. Scanning the same label again adds one more. Set how many, then book them all out: the stock comes off the shelf and goes on the build&apos;s costs. Print labels from <Link href={`${base}/materials/labels`} style={link}>QR labels</Link>.</p>
      </header>
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-5 max-w-4xl">
        <section style={card} className="flex flex-col gap-4">
          <div className="flex gap-3 flex-wrap items-end">
            <div className="flex-1 min-w-[14rem]"><label htmlFor="so-job" style={lbl}>Build</label>
              <select id="so-job" value={jobId} onChange={e => setJobId(e.target.value)} style={{ ...input, fontSize: 16 }}>
                <option value="">Pick a build…</option>{jobs.map(j => <option key={j.id} value={j.id}>{j.number} {j.title}</option>)}
              </select></div>
            <div role="group" aria-label="Out or back" className="flex">
              {([["book_out", "Out to the build"], ["return", "Back in from it"]] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className="text-sm font-bold px-3 py-2.5"
                  style={kind === k ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)", border: "2px solid var(--tws-char)" } : { background: "var(--tws-card)", color: "var(--tws-ink)", border: "2px solid var(--tws-line)" }}>{l}</button>
              ))}
            </div>
          </div>
          <ScanBox items={items} onItem={add} />
        </section>

        {done && <p role="status" style={{ ...card, margin: 0, fontWeight: 700 }}>{done}</p>}

        <section style={card} className="flex flex-col gap-3" aria-label="Scanned">
          <h2 style={h2}>Scanned <span style={muted}>· {lines.length}</span></h2>
          {lines.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing yet. Scan a label to start.</p> : (
            <ul className="flex flex-col">
              {lines.map((l, n) => {
                const have = stock.get(l.item.id) ?? 0, over = kind === "book_out" && Number(l.quantity) > have;
                return (
                  <li key={l.item.id} className="py-2.5 flex gap-3 items-center flex-wrap" style={{ borderTop: n ? "1px solid var(--tws-line-soft)" : "none" }}>
                    <span className="flex-1 min-w-[12rem] text-sm"><strong>{l.item.name}</strong> <span style={muted}>#{l.item.code} · {qty(have)} {l.item.unit} in stock</span>
                      {over && <span className="block" style={{ color: "var(--tws-bad-ink)" }}>More than is in stock</span>}</span>
                    <label className="sr-only" htmlFor={`so-q${l.item.id}`}>How many {l.item.name}</label>
                    <input id={`so-q${l.item.id}`} type="number" min="0" step="any" inputMode="decimal" value={l.quantity} onChange={e => setLines(ls => ls.map(x => x.item.id === l.item.id ? { ...x, quantity: e.target.value } : x))} style={{ ...input, width: 90, fontSize: 16 }} />
                    <span className="text-sm" style={muted}>{l.item.unit}</span>
                    <button type="button" onClick={() => setLines(ls => ls.filter(x => x.item.id !== l.item.id))} className="text-xs font-semibold" style={{ color: "var(--tws-accent-ink)" }}>Remove</button>
                  </li>
                );
              })}
            </ul>
          )}
          {lines.length > 0 && <button type="button" disabled={busy || !jobId} onClick={send} style={{ ...btnSolid, alignSelf: "flex-start" }}>
            {busy ? "Saving…" : !job ? "Pick the build first" : `${kind === "book_out" ? "Book out" : "Return"} ${lines.length} item${lines.length === 1 ? "" : "s"} ${kind === "book_out" ? "to" : "from"} ${job.number}`}</button>}
        </section>
      </div>
    </>
  );
}
