"use client";

// Repairs and inspections on rental kit (3 Dec 2026). Repairs: kit that came back damaged, failed an
// inspection or was reported, fixed in-house or sent to a supplier; the cost can be flagged to
// Finance and charged to the hire's client; beyond repair it's written off. Inspections: record PAT
// and other checks by scanning barcodes, and see what's overdue, never done or failed.
import { useCallback, useEffect, useRef, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { card, h2, muted, btnSolid, btnLine, input, label as lbl } from "@/lib/twsUi";
import { RentalsHeader, Chip, api } from "@/components/rentals/shared";
import { gbp, type RentalsData } from "@/components/rentals/format";
import FinanceFlag, { type Flag } from "@/components/rentals/FinanceFlag";
import { CheckChips, type CheckState } from "@/components/rentals/Inspections";
import DamagePhotos, { type PhotoRow } from "@/components/rentals/DamagePhotos";
import { londonToday } from "@/lib/today";

type Repair = {
  id: number; source: "checkin" | "inspection" | "manual"; fault: string; status: "open" | "fixed" | "written_off"; where: "in_house" | "supplier"; supplierName: string | null;
  sentAt: string | null; backAt: string | null; cost: number | null; workDone: string | null; chargedAmount: number | null; createdAt: string; closedAt: string | null;
  unit: { id: number; barcode: string; status: string; product: { id: number; name: string; replacementCost: number | null } };
  hire: { id: number; number: string; title: string; status: string; clientName: string | null } | null;
  openedBy: { name: string } | null; closedBy: { name: string } | null; financeFlag: Flag | null; photos?: PhotoRow[];
};
type Due = { rows: { unit: { id: number; barcode: string; status: string; location: string | null; outOn: string | null; product: { id: number; name: string } }; checks: CheckState[] }[];
  counts: { units: number; failed: number; overdue: number; never: number; soon: number }; kinds: { kind: string; label: string | null; name: string }[] };

const SOURCE = { checkin: "Came back damaged", inspection: "Failed an inspection", manual: "Reported" } as const;
const link = { color: "var(--tws-accent-ink)" } as const;
const todayIso = () => londonToday();

export default function Repairs({ initial, tab: tab0, openId }: { initial: RentalsData; tab: "repairs" | "inspections"; openId: number | null }) {
  const { space } = initial;
  const S = `/api/spaces/${space.slug}/rentals`;
  const [tab, setTab] = useState(tab0);
  const [data, setData] = useState<{ open: Repair[]; closed: Repair[] } | null>(null);
  const [due, setDue] = useState<Due | null>(null);
  const [report, setReport] = useState<{ barcode: string; fault: string } | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  const load = useCallback(async () => { const d = await api<{ open: Repair[]; closed: Repair[] }>(`${S}/repairs`); if (d) setData(d); }, [S]);
  const loadDue = useCallback(async () => { const d = await api<Due>(`${S}/inspections`); if (d) setDue(d); }, [S]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads both lists when the page opens
  useEffect(() => { load(); loadDue(); }, [load, loadDue]);
  useEffect(() => { if (openId && data) document.getElementById(`repair-${openId}`)?.scrollIntoView({ block: "center" }); }, [openId, data]);

  async function reportFault(e: React.FormEvent) {
    e.preventDefault();
    if (!report) return;
    if (await api(`${S}/repairs`, "POST", report)) { setReport(null); load(); loadDue(); }
  }
  const put = (r: Repair) => setData(d => d && (r.status === "open" ? { ...d, open: d.open.map(x => (x.id === r.id ? r : x)) } : { open: d.open.filter(x => x.id !== r.id), closed: [r, ...d.closed.filter(x => x.id !== r.id)] }));
  const act = async (r: Repair, body: Record<string, unknown>) => { const x = await api<Repair>(`/api/rentals/repairs/${r.id}`, "PATCH", body); if (x) { put(x); if (x.status !== r.status) { load(); loadDue(); } } return !!x; };

  const counts = due?.counts;
  return (
    <>
      <RentalsHeader space={space} title="Repairs & inspections" line="Kit in repair, and the PAT tests and other checks every unit needs">
        <button type="button" style={btnSolid} onClick={() => { setTab("repairs"); setReport({ barcode: "", fault: "" }); }}>+ Report a fault</button>
      </RentalsHeader>
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-5">
        <div className="flex gap-2 flex-wrap">
          <Chip on={tab === "repairs"} onClick={() => setTab("repairs")}>Repairs{data ? ` (${data.open.length})` : ""}</Chip>
          <Chip on={tab === "inspections"} onClick={() => setTab("inspections")}>Inspections{counts ? ` (${counts.failed + counts.overdue} need doing)` : ""}</Chip>
        </div>

        {tab === "repairs" && (
          <>
            {report && (
              <form onSubmit={reportFault} style={card} className="flex flex-col gap-3" aria-label="Report a fault">
                <h2 style={h2}>Report a fault</h2>
                <p className="text-sm" style={muted}>The unit goes into repair and can&apos;t go out on a hire until it&apos;s fixed.</p>
                <div className="flex gap-3 flex-wrap items-end">
                  <div><label style={lbl} htmlFor="rf-code">Barcode</label><input id="rf-code" autoFocus style={{ ...input, width: 180, fontFamily: "ui-monospace, monospace" }} value={report.barcode} onChange={e => setReport({ ...report, barcode: e.target.value })} /></div>
                  <div className="flex-1 min-w-[220px]"><label style={lbl} htmlFor="rf-fault">What&apos;s wrong</label><input id="rf-fault" style={input} maxLength={1000} value={report.fault} onChange={e => setReport({ ...report, fault: e.target.value })} /></div>
                  <button type="submit" style={btnSolid}>Put into repair</button><button type="button" style={btnLine} onClick={() => setReport(null)}>Cancel</button>
                </div>
              </form>
            )}
            {!data ? <p className="text-sm" style={muted}>Loading…</p> : data.open.length === 0 ? <section style={card}><p className="text-sm" style={muted}>Nothing in repair.</p></section>
              : <div className="flex flex-col gap-3">{data.open.map(r => <RepairCard key={r.id} r={r} slug={space.slug} act={act} onFlag={load} highlight={r.id === openId} />)}</div>}
            {data && data.closed.length > 0 && (
              <section className="flex flex-col gap-2">
                <button type="button" className="self-start text-sm font-semibold" style={link} onClick={() => setShowClosed(v => !v)}>{showClosed ? "Hide" : "Show"} finished repairs ({data.closed.length})</button>
                {showClosed && <div className="flex flex-col gap-3">{data.closed.map(r => <RepairCard key={r.id} r={r} slug={space.slug} act={act} onFlag={load} highlight={r.id === openId} />)}</div>}
              </section>
            )}
          </>
        )}

        {tab === "inspections" && <InspectionsTab S={S} due={due} reload={() => { loadDue(); load(); }} slug={space.slug} />}
      </div>
    </>
  );
}

function RepairCard({ r, slug, act, onFlag, highlight }: { r: Repair; slug: string; act: (r: Repair, b: Record<string, unknown>) => Promise<boolean>; onFlag: () => void; highlight: boolean }) {
  const [edit, setEdit] = useState({ cost: r.cost == null ? "" : String(r.cost), workDone: r.workDone ?? "" });
  const [send, setSend] = useState<{ supplierName: string; sentAt: string } | null>(null);
  const [close, setClose] = useState<{ action: "fixed" | "write_off"; retestBy: string } | null>(null);
  const [charge, setCharge] = useState<string | null>(null);
  const open = r.status === "open";
  const changed = edit.cost !== (r.cost == null ? "" : String(r.cost)) || edit.workDone !== (r.workDone ?? "");
  const where = r.where === "supplier" ? (r.backAt ? `Back from ${r.supplierName} ${fmtDate(r.backAt)}` : `With ${r.supplierName} since ${fmtDate(r.sentAt!)}`) : "In-house";
  return (
    <section id={`repair-${r.id}`} style={{ ...card, ...(highlight ? { outline: "3px solid var(--tws-accent)" } : {}) }} className="flex flex-col gap-3 min-w-0" aria-label={`Repair: ${r.unit.product.name} ${r.unit.barcode}`}>
      <div className="flex justify-between gap-3 flex-wrap items-start">
        <div className="min-w-0">
          <h2 style={h2}>{r.unit.product.name} <span style={{ fontFamily: "ui-monospace, monospace" }}>{r.unit.barcode}</span></h2>
          <p className="text-sm" style={muted}>{SOURCE[r.source]}{r.hire ? <> on <a href={`/spaces/${slug}/hires?hire=${r.hire.id}`} className="font-semibold" style={link}>{r.hire.number}</a>{r.hire.clientName ? ` (${r.hire.clientName})` : ""}</> : ""} · {fmtDate(r.createdAt)}{r.openedBy ? ` by ${r.openedBy.name}` : ""}</p>
        </div>
        <span className="text-[11px] font-bold px-2 py-1" style={open ? { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" } : r.status === "fixed" ? { background: "var(--tws-accent-light)", color: "var(--tws-ink)" } : { background: "var(--tws-bad-bg)", color: "var(--tws-bad-ink)" }}>
          {open ? where : r.status === "fixed" ? `Fixed ${r.closedAt ? fmtDate(r.closedAt) : ""}` : "Written off"}</span>
      </div>
      <p className="text-sm whitespace-pre-wrap"><strong>Fault:</strong> {r.fault}</p>
      <DamagePhotos photos={r.photos ?? []} target={{ repairId: r.id }} onChange={onFlag} canAdd={open} />

      <div className="flex gap-3 flex-wrap items-end">
        <div className="flex-1 min-w-[200px]"><label style={lbl} htmlFor={`wd-${r.id}`}>Work done</label><input id={`wd-${r.id}`} style={input} maxLength={1000} value={edit.workDone} onChange={e => setEdit({ ...edit, workDone: e.target.value })} /></div>
        <div><label style={lbl} htmlFor={`co-${r.id}`}>Cost £ (ex VAT)</label><input id={`co-${r.id}`} style={{ ...input, width: 110 }} inputMode="decimal" value={edit.cost} onChange={e => setEdit({ ...edit, cost: e.target.value })} /></div>
        {changed && <button type="button" style={btnLine} onClick={() => act(r, { action: "update", cost: edit.cost, workDone: edit.workDone })}>Save</button>}
      </div>

      <div className="flex gap-x-4 gap-y-2 flex-wrap items-center text-sm">
        {open && r.where === "in_house" && !send && <button type="button" className="font-semibold" style={link} onClick={() => setSend({ supplierName: "", sentAt: todayIso() })}>Send to a supplier</button>}
        {open && r.where === "supplier" && !r.backAt && <button type="button" className="font-semibold" style={link} onClick={() => act(r, { action: "back" })}>Back from {r.supplierName}</button>}
        {r.where === "supplier" && r.cost != null && r.cost > 0 && <FinanceFlag url={`/api/rentals/repairs/${r.id}/flag`} flag={r.financeFlag} body={{}} label="Ready to pay" now={r.cost} onChange={onFlag} />}
        {r.hire && r.hire.status !== "cancelled" && (charge === null
          ? <button type="button" className="font-semibold" style={link} onClick={() => setCharge(r.cost ? String(r.cost) : "")}>{r.chargedAmount ? `Charged ${gbp(r.chargedAmount)} on ${r.hire.number} · charge more` : "Charge the client"}</button>
          : <span className="flex gap-2 items-center flex-wrap"><label htmlFor={`ch-${r.id}`} style={muted}>Charge {r.hire.clientName ?? "the client"} £</label><input id={`ch-${r.id}`} style={{ ...input, width: 100, padding: "4px 6px" }} inputMode="decimal" value={charge} onChange={e => setCharge(e.target.value)} />
            <button type="button" className="font-semibold" style={link} onClick={async () => { if (await act(r, { action: "charge", amount: charge })) setCharge(null); }}>Add to {r.hire.number}</button>
            <button type="button" style={muted} onClick={() => setCharge(null)}>Cancel</button></span>)}
        {open && !close && <>
          <button type="button" className="font-semibold" style={link} onClick={() => setClose({ action: "fixed", retestBy: "" })}>Fixed</button>
          <button type="button" className="font-semibold" style={{ color: "var(--tws-bad-ink)" }} onClick={() => setClose({ action: "write_off", retestBy: "" })}>Write off</button>
        </>}
        {!open && <button type="button" className="font-semibold" style={muted} onClick={async () => { if (await confirmDialog("Open this repair again? The unit goes back into repair.", { confirmLabel: "Open again" })) act(r, { action: "reopen" }); }}>Open again</button>}
      </div>

      {send && (
        <div className="flex gap-2 items-end flex-wrap p-3" style={{ background: "var(--tws-tint)" }}>
          <div><label style={lbl} htmlFor={`sn-${r.id}`}>Sent to</label><input id={`sn-${r.id}`} autoFocus style={{ ...input, width: 200 }} maxLength={120} placeholder="Supplier" value={send.supplierName} onChange={e => setSend({ ...send, supplierName: e.target.value })} /></div>
          <div><label style={lbl} htmlFor={`sd-${r.id}`}>On</label><input id={`sd-${r.id}`} type="date" style={{ ...input, width: "auto" }} value={send.sentAt} onChange={e => setSend({ ...send, sentAt: e.target.value })} /></div>
          <button type="button" style={btnSolid} onClick={async () => { if (await act(r, { action: "send", ...send })) setSend(null); }}>Save</button><button type="button" style={btnLine} onClick={() => setSend(null)}>Cancel</button>
        </div>
      )}
      {close && (
        <div className="flex flex-col gap-2 p-3" style={{ background: "var(--tws-tint)" }}>
          {close.action === "fixed" ? <>
            <p className="text-sm">Mark it fixed? It goes back into service{r.source === "inspection" ? " once it has passed its check again" : ""}.</p>
            {r.source === "inspection" && <div><label style={lbl} htmlFor={`rt-${r.id}`}>Retested and passed by (records a pass today)</label><input id={`rt-${r.id}`} style={{ ...input, width: 240 }} maxLength={120} value={close.retestBy} onChange={e => setClose({ ...close, retestBy: e.target.value })} /></div>}
          </> : <p className="text-sm">Write it off? The unit is retired: it can&apos;t be hired again. Say why under <strong>Work done</strong>.</p>}
          <div className="flex gap-2">
            <button type="button" style={close.action === "fixed" ? btnSolid : { ...btnSolid, background: "var(--tws-bad-ink)" }} onClick={async () => { if (await act(r, { action: close.action, workDone: edit.workDone, cost: edit.cost, retestBy: close.retestBy })) setClose(null); }}>{close.action === "fixed" ? "Mark fixed" : "Write off"}</button>
            <button type="button" style={btnLine} onClick={() => setClose(null)}>Cancel</button>
          </div>
        </div>
      )}
      {!open && r.closedBy && <p className="text-xs" style={muted}>Closed by {r.closedBy.name}</p>}
    </section>
  );
}

const FILTERS = [["need", "Failed or overdue"], ["never", "Never done"], ["soon", "Due in 30 days"], ["all", "All"]] as const;

function InspectionsTab({ S, due, reload, slug }: { S: string; due: Due | null; reload: () => void; slug: string }) {
  const [form, setForm] = useState({ kind: "", passed: true, doneBy: "", doneAt: todayIso(), notes: "", barcode: "" });
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("need");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const kinds = due?.kinds ?? [];
  const kindKey = (k: { kind: string; label: string | null }) => `${k.kind}|${k.label ?? ""}`;
  const chosen = form.kind || (kinds[0] ? kindKey(kinds[0]) : "");

  // One barcode after another (a handheld scanner presses Enter): the rest of the form stays
  async function record(e: React.FormEvent) {
    e.preventDefault();
    if (!form.barcode.trim() || busy) return;
    const [kind, label] = chosen.split("|");
    setBusy(true);
    let r: Response;
    // A dropped connection clears busy and says so, rather than leaving the scan box stuck.
    try { r = await fetch(`${S}/inspections`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ barcode: form.barcode, kind, label: label || undefined, passed: form.passed, doneBy: form.doneBy, doneAt: form.doneAt, notes: form.notes }) }); }
    catch { setBusy(false); setFlash({ ok: false, text: "Couldn't reach the Hub. Check your connection and try again." }); return; }
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setFlash(r.ok ? { ok: true, text: j.message } : { ok: false, text: j.error ?? "That didn't save" });
    setForm(f => ({ ...f, barcode: "", notes: "" }));
    if (r.ok) reload();
    box.current?.focus();
  }

  const rows = (due?.rows ?? []).filter(x => filter === "all" || x.checks.some(c => (filter === "need" ? c.state === "failed" || c.state === "overdue" : c.state === filter)));
  return (
    <>
      {due && (
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
          {[["Failed", due.counts.failed, "can't go out"], ["Overdue", due.counts.overdue, "can go out, with a warning"], ["Never done", due.counts.never, "no result on record"], ["Due soon", due.counts.soon, "in the next 30 days"]].map(([k, v, l]) => (
            <div key={k as string} style={{ ...card, padding: 14 }}><div className="text-xs font-bold" style={muted}>{k}</div><div className="text-2xl font-bold">{v}</div><div className="text-xs" style={muted}>{l}</div></div>))}
        </div>
      )}
      <form onSubmit={record} style={card} className="flex flex-col gap-3" aria-label="Record an inspection">
        <h2 style={h2}>Record a result</h2>
        {kinds.length === 0 ? <p className="text-sm" style={muted}>No product needs inspections yet. On <a href={`/spaces/${slug}/kit`} style={link} className="font-semibold">Kit</a>, open a product and add its inspections (PAT every 12 months, for example).</p> : <>
          <div className="flex gap-3 flex-wrap items-end">
            <div><label style={lbl} htmlFor="in-kind">Check</label><select id="in-kind" style={{ ...input, width: "auto" }} value={chosen} onChange={e => setForm({ ...form, kind: e.target.value })}>
              {kinds.map(k => <option key={kindKey(k)} value={kindKey(k)}>{k.name}</option>)}</select></div>
            <div><label style={lbl} htmlFor="in-by">Done by</label><input id="in-by" style={{ ...input, width: 180 }} maxLength={120} value={form.doneBy} onChange={e => setForm({ ...form, doneBy: e.target.value })} placeholder="Name or contractor" /></div>
            <div><label style={lbl} htmlFor="in-on">On</label><input id="in-on" type="date" style={{ ...input, width: "auto" }} value={form.doneAt} onChange={e => setForm({ ...form, doneAt: e.target.value })} /></div>
            <fieldset className="flex gap-2 items-center"><legend className="sr-only">Result</legend>
              <Chip on={form.passed} onClick={() => setForm({ ...form, passed: true })}>Pass</Chip>
              <Chip on={!form.passed} onClick={() => setForm({ ...form, passed: false })}>Fail</Chip></fieldset>
          </div>
          <div className="flex gap-3 flex-wrap items-end">
            <div><label style={lbl} htmlFor="in-code">Scan or type a barcode, then Enter</label><input id="in-code" ref={box} style={{ ...input, width: 220, fontFamily: "ui-monospace, monospace", fontSize: 18 }} value={form.barcode} onChange={e => setForm({ ...form, barcode: e.target.value })} /></div>
            <div className="flex-1 min-w-[200px]"><label style={lbl} htmlFor="in-notes">Notes {form.passed ? "(optional)" : "(what failed)"}</label><input id="in-notes" style={input} maxLength={500} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
            <button type="submit" disabled={busy} style={btnSolid}>Record</button>
          </div>
          {!form.passed && <p className="text-xs" style={{ color: "var(--tws-bad-ink)" }}>A fail puts the unit into repair: it can&apos;t go out until it passes again.</p>}
          {flash && <div role={flash.ok ? "status" : "alert"} className="px-3 py-2 text-sm font-semibold" style={flash.ok ? { background: "var(--tws-accent-light)" } : { background: "var(--tws-bad-bg)", color: "var(--tws-bad-ink)" }}>{flash.text}</div>}
        </>}
      </form>

      <section style={card} className="flex flex-col gap-3 min-w-0" aria-label="Units">
        <div className="flex justify-between gap-3 flex-wrap items-center">
          <h2 style={h2}>Units</h2>
          <div className="flex gap-2 flex-wrap">{FILTERS.map(([k, v]) => <Chip key={k} on={filter === k} onClick={() => setFilter(k)}>{v}</Chip>)}</div>
        </div>
        {!due ? <p className="text-sm" style={muted}>Loading…</p> : rows.length === 0 ? <p className="text-sm" style={muted}>{filter === "all" ? "Every unit is up to date." : "Nothing here."}</p> : (
          <ul className="flex flex-col">{rows.map(x => (
            <li key={x.unit.id} className="py-2 flex gap-3 flex-wrap items-start" style={{ borderTop: "1px solid var(--tws-line-soft)" }}>
              <span className="min-w-[200px]"><a href={`/spaces/${slug}/kit?product=${x.unit.product.id}`} className="font-semibold" style={link}>{x.unit.product.name}</a> <span style={{ fontFamily: "ui-monospace, monospace" }}>{x.unit.barcode}</span>
                <span className="block text-xs" style={muted}>{[x.unit.status === "repair" ? "In repair" : null, x.unit.outOn ? `Out on ${x.unit.outOn}` : null, x.unit.location ? `Shelf ${x.unit.location}` : null].filter(Boolean).join(" · ")}</span></span>
              <CheckChips checks={x.checks} />
            </li>))}</ul>
        )}
      </section>
    </>
  );
}
