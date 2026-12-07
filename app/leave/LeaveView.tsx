"use client";

// Holidays and leave (resource planning, Dec 2026). My leave: ask for days off, see what's approved
// and what's left of my holiday. To approve: decide the leave of the people I approve for (admins:
// anyone), seeing what it clashes with, and put leave in for them. People (admins): each person's
// days a year and approver, and when the leave year starts. Rules in lib/leave.
import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { LEAVE_KIND, LEAVE_STATUS, leaveDays, leaveWhen, daysText, type LeaveKind, type LeaveStatus } from "@/lib/leave";

type Req = { id: number; userId: number; kind: LeaveKind; startDate: string; endDate: string; startHalf: boolean; endHalf: boolean; days: number; status: LeaveStatus; note: string | null;
  decisionNote: string | null; decidedAt: string | null; user: { id: number; name: string }; decidedBy: { name: string } | null; createdById: number | null };
type Summary = { allowance: number | null; approved: number; pending: number; left: number | null; own?: boolean } | null;
type Year = { from: string; to: string; label: string };
export type Mine = { me: { id: number; name: string }; today: string; year: Year; summary: Summary; requests: Req[]; approver: string | null; approves: boolean; admin: boolean };
type Clash = { what: string; from: string; to: string };
type Approve = { waiting: (Req & { summary: Summary; clashes: Clash[]; own: boolean })[]; decided: Req[]; year: Year; people: { id: number; name: string }[] };
type People = { settings: { yearStart: number; defaultAllowance: number }; year: Year; people: { id: number; name: string; email: string; leaveAllowance: number | null; leaveApproverId: number | null; homeEntity: { name: string; shortName: string | null } | null; summary: Summary }[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp: React.CSSProperties = { width: "100%", padding: "7px 9px", border: "1px solid var(--psg-card-border)", borderRadius: 6, fontSize: 13, color: "#fff", backgroundColor: "rgba(255,255,255,0.04)", boxSizing: "border-box" };
const lbl = "block text-[11px] font-semibold uppercase tracking-wider mb-1";
const TONE: Record<LeaveStatus, [string, string]> = { pending: ["rgba(251,191,36,0.15)", "#fcd34d"], approved: ["rgba(52,211,153,0.15)", "#6ee7b7"], declined: ["rgba(248,113,113,0.2)", "#fca5a5"], cancelled: ["rgba(148,163,184,0.15)", "#cbd5e1"] };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const blank = (today: string) => ({ userId: "", kind: "holiday" as LeaveKind, startDate: today, endDate: today, startHalf: false, endHalf: false, note: "" });
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

async function call<T>(url: string, method = "GET", body?: unknown): Promise<T | null> {
  // Never throws: offline gets a message, so no button stays stuck (round 4 audit)
  const r = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  if (!r) { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); return null; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(j.error ?? "That didn't work. Try again."); return null; }
  return j as T;
}

function Chip({ s }: { s: LeaveStatus }) {
  return <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: TONE[s][0], color: TONE[s][1] }}>{LEAVE_STATUS[s]}</span>;
}

function Tiles({ s, year }: { s: Summary; year: Year }) {
  if (!s) return null;
  const over = s.left != null && s.left < 0;
  return (
    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4" aria-label={`Holiday ${year.label}`}>
      {([["Days a year", s.allowance == null ? "—" : num(s.allowance)], ["Approved", num(s.approved)], ["Waiting", num(s.pending)], [over ? "Over by" : "Left", s.left == null ? "—" : num(Math.abs(s.left))]] as const).map(([l, v]) => (
        <div key={l} className="rounded-xl border px-4 py-3" style={{ ...card, ...(l === "Over by" ? { borderColor: "rgba(248,113,113,0.6)" } : {}) }}>
          <div className="text-[11px] uppercase tracking-wider" style={muted}>{l}</div>
          <div className="text-2xl font-bold text-white">{v}</div>
        </div>
      ))}
    </div>
  );
}

/** The ask / put-in form. `people` set = putting it in for someone else (approved straight away). */
function LeaveForm({ today, people, onDone, onCancel }: { today: string; people?: { id: number; name: string }[]; onDone: (r: { clashes: Clash[]; summary: Summary }) => void; onCancel: () => void }) {
  const [f, setF] = useState(blank(today));
  const [busy, setBusy] = useState(false);
  const end = f.endDate < f.startDate ? f.startDate : f.endDate;
  const days = f.startDate ? leaveDays({ startDate: f.startDate, endDate: end, startHalf: f.startHalf, endHalf: f.endHalf }) : 0;
  const one = f.startDate === end;
  async function send() {
    if (people && !f.userId) return alertDialog("Pick who it's for");
    setBusy(true);
    const r = await call<{ clashes: Clash[]; summary: Summary }>("/api/leave", "POST", { ...f, endDate: end, userId: people ? f.userId : undefined });
    setBusy(false);
    if (r) onDone(r);
  }
  return (
    <div className="rounded-xl border p-4 space-y-3" style={card} role="group" aria-label={people ? "Put in leave for someone" : "Ask for leave"}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {people && <div><label className={lbl} style={muted} htmlFor="lv-who">Who</label>
          <select id="lv-who" style={inp} value={f.userId} onChange={e => setF({ ...f, userId: e.target.value })}>
            <option value="">Pick someone</option>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
        <div><label className={lbl} style={muted} htmlFor="lv-kind">What</label>
          <select id="lv-kind" style={inp} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as LeaveKind })}>
            {Object.entries(LEAVE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className={lbl} style={muted} htmlFor="lv-from">First day off</label>
          <input id="lv-from" type="date" style={inp} value={f.startDate} onChange={e => setF({ ...f, startDate: e.target.value, endDate: f.endDate < e.target.value ? e.target.value : f.endDate })} /></div>
        <div><label className={lbl} style={muted} htmlFor="lv-to">Last day off</label>
          <input id="lv-to" type="date" style={inp} min={f.startDate} value={end} onChange={e => setF({ ...f, endDate: e.target.value })} /></div>
      </div>
      <div className="flex flex-wrap gap-4 text-sm text-white">
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.startHalf} onChange={e => setF({ ...f, startHalf: e.target.checked, ...(one && e.target.checked ? { endHalf: false } : {}) })} />{one ? "Afternoon only" : "Off from midday on the first day"}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.endHalf} onChange={e => setF({ ...f, endHalf: e.target.checked, ...(one && e.target.checked ? { startHalf: false } : {}) })} />{one ? "Morning only" : "Back at midday on the last day"}</label>
      </div>
      <div><label className={lbl} style={muted} htmlFor="lv-note">Note (optional)</label>
        <input id="lv-note" style={inp} maxLength={500} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder={people ? "" : "Anything your approver should know"} /></div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || days <= 0} onClick={send} className="text-sm font-semibold px-3 py-2 rounded disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)", color: "#fff" }}>{people ? "Put it in (approved)" : "Ask for it"}</button>
        <button type="button" onClick={onCancel} className="text-sm px-3 py-2" style={muted}>Cancel</button>
        <span className="text-sm" style={{ color: days > 0 ? "#fff" : "#fca5a5" }}>{days > 0 ? `${daysText(days)} (weekends and bank holidays don't count)` : "Those days are all weekends or bank holidays"}</span>
      </div>
    </div>
  );
}

function ReqLine({ r, who, children }: { r: Req; who?: boolean; children?: React.ReactNode }) {
  return (
    <li className="rounded-lg border px-3 py-2 flex flex-wrap items-center gap-3 text-sm" style={card}>
      <span className="flex-1 min-w-[220px] text-white">
        {who && <strong>{r.user.name} · </strong>}{LEAVE_KIND[r.kind]}: {leaveWhen(r)} <span style={muted}>· {daysText(r.days)}</span>
        {r.note && <span className="block text-xs" style={muted}>“{r.note}”</span>}
        {r.decidedBy && r.status !== "pending" && <span className="block text-xs" style={muted}>{LEAVE_STATUS[r.status]} by {r.decidedBy.name}{r.decisionNote ? `: ${r.decisionNote}` : ""}</span>}
      </span>
      <Chip s={r.status} />
      {children}
    </li>
  );
}

export default function LeaveView({ initial }: { initial: Mine }) {
  const params = useSearchParams(), router = useRouter();
  const tab = params.get("tab") === "approve" && initial.approves ? "approve" : params.get("tab") === "people" && initial.admin ? "people" : "mine";
  const [mine, setMine] = useState(initial);
  const [appr, setAppr] = useState<Approve | null>(null);
  const [ppl, setPpl] = useState<People | null>(null);
  const [asking, setAsking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [acting, setActing] = useState<number | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const go = (t: string) => router.replace(t === "mine" ? "/leave" : `/leave?tab=${t}`);

  const loadMine = useCallback(async () => { const r = await call<Mine>("/api/leave?tab=mine"); if (r) setMine(r); }, []);
  const loadAppr = useCallback(async () => { const r = await call<Approve>("/api/leave?tab=approve"); if (r) setAppr(r); }, []);
  const loadPpl = useCallback(async () => { const r = await call<People>("/api/leave?tab=people"); if (r) setPpl(r); }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads a tab's data when it's opened
    if (tab === "approve") loadAppr(); else if (tab === "people") loadPpl();
  }, [tab, loadAppr, loadPpl]);

  async function asked(r: { clashes: Clash[]; summary: Summary }, forOther: boolean) {
    setAsking(false); setAdding(false);
    const notes = [];
    if (r.clashes.length) notes.push(`${forOther ? "They're" : "You're"} down for ${r.clashes.map(c => c.what).join(", ")} on some of those days.`);
    if (r.summary?.left != null && r.summary.left < 0) notes.push(`That's ${num(-r.summary.left)} day${r.summary.left === -1 ? "" : "s"} over the holiday allowance.`);
    if (notes.length) await alertDialog(`${forOther ? "Put in" : "Asked for"}. ${notes.join(" ")}${forOther ? "" : " Your approver will see this."}`);
    loadMine(); if (forOther) loadAppr();
  }
  async function act(r: Req, action: "approve" | "decline" | "cancel") {
    if (action !== "approve" && !(await confirmDialog(action === "decline" ? `Decline ${r.user.name}'s ${LEAVE_KIND[r.kind].toLowerCase()}, ${leaveWhen(r)}?` : `Cancel ${r.userId === mine.me.id ? "your" : `${r.user.name}'s`} ${LEAVE_KIND[r.kind].toLowerCase()}, ${leaveWhen(r)}?`, { confirmLabel: action === "decline" ? "Decline" : "Cancel it", danger: true }))) return;
    setActing(r.id); setDoneMsg(null);
    const ok = await call(`/api/leave/${r.id}`, "PATCH", { action });
    setActing(null);
    if (ok) {
      setDoneMsg(`${action === "approve" ? "Approved" : action === "decline" ? "Declined" : "Cancelled"}: ${r.userId === mine.me.id ? "your" : `${r.user.name}'s`} ${LEAVE_KIND[r.kind].toLowerCase()}, ${leaveWhen(r)}.`);
      loadMine(); if (tab === "approve") loadAppr();
    }
  }
  async function setPerson(id: number, body: Record<string, unknown>) { if (await call(`/api/leave/people/${id}`, "PUT", body)) loadPpl(); }
  async function setSettings(body: Record<string, unknown>) { if (await call("/api/leave/settings", "PUT", body)) loadPpl(); }

  const upcoming = mine.requests.filter(r => r.endDate >= mine.today && r.status !== "cancelled" && r.status !== "declined").sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const past = mine.requests.filter(r => !upcoming.includes(r));
  const tabs: [string, string][] = [["mine", "My leave"], ...(mine.approves ? [["approve", "To approve"] as [string, string]] : []), ...(mine.admin ? [["people", "People and allowances"] as [string, string]] : [])];

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <header className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold text-white m-0">Holidays and leave</h1>
          <p className="text-sm m-0 mt-1" style={muted}>Ask for days off; your approver says yes or no. Approved and waiting leave shows on the resource planner.</p>
        </div>
        <a href="/planner" className="text-sm font-semibold" style={{ color: "var(--psg-blue-light, #93c5fd)" }}>Resource planner →</a>
      </header>
      {doneMsg && <p role="status" className="text-sm m-0" style={{ color: "#6ee7b7" }}>✓ {doneMsg}</p>}
      {tabs.length > 1 && <div className="flex gap-2" role="tablist">{tabs.map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go(k)} className="text-sm px-3 py-1.5 rounded-full" style={tab === k ? { backgroundColor: "var(--psg-blue)", color: "#fff" } : { ...muted, border: "1px solid var(--psg-card-border)" }}>{l}</button>
      ))}</div>}

      {tab === "mine" && <>
        <Tiles s={mine.summary} year={mine.year} />
        <p className="text-sm m-0" style={muted}>Holiday year {mine.year.label} · {mine.approver ? <>approved by <strong className="text-white">{mine.approver}</strong></> : "nobody else approves your leave, so it's approved as you put it in"}. Time off in lieu, sickness, unpaid and other leave don&apos;t use up your holiday.</p>
        {asking ? <LeaveForm today={mine.today} onDone={r => asked(r, false)} onCancel={() => setAsking(false)} />
          : <button type="button" onClick={() => setAsking(true)} className="text-sm font-semibold px-3 py-2 rounded" style={{ backgroundColor: "var(--psg-blue)", color: "#fff" }}>+ Ask for leave</button>}
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-white m-0">Coming up and waiting</h2>
          {upcoming.length ? <ul className="space-y-2 list-none p-0 m-0">{upcoming.map(r => (
            <ReqLine key={r.id} r={r}>{(r.status === "pending" || r.startDate > mine.today) && <button type="button" className="text-xs font-semibold" style={{ color: "#fca5a5" }} onClick={() => act(r, "cancel")}>Cancel</button>}</ReqLine>
          ))}</ul> : <p className="text-sm m-0" style={muted}>Nothing booked.</p>}
        </section>
        {past.length > 0 && <section className="space-y-2">
          <h2 className="text-sm font-semibold text-white m-0">Earlier, declined and cancelled</h2>
          <ul className="space-y-2 list-none p-0 m-0">{past.map(r => <ReqLine key={r.id} r={r} />)}</ul>
        </section>}
      </>}

      {tab === "approve" && (appr ? <>
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-white m-0">Waiting for you <span className="font-normal" style={muted}>· {appr.waiting.length}</span></h2>
          {appr.waiting.length ? <ul className="space-y-2 list-none p-0 m-0">{appr.waiting.map(r => (
            <ReqLine key={r.id} r={r} who>
              <span className="basis-full text-xs" style={muted}>
                {r.summary?.left != null && r.kind === "holiday" ? `${num(r.summary.left)} days left after this and their other waiting holiday${r.summary.left < 0 ? " (over their allowance)" : ""}. ` : ""}
                {r.clashes.length ? <span style={{ color: "#fcd34d" }}>Down for {r.clashes.map(c => c.what).join(", ")} on some of those days. </span> : "Not down for any shows those days. "}
                {!r.own && "You're deciding as an admin."}
              </span>
              <button type="button" disabled={acting === r.id} className="text-xs font-semibold px-3 py-1.5 rounded disabled:opacity-50" style={{ backgroundColor: "rgba(52,211,153,0.2)", color: "#6ee7b7" }} onClick={() => act(r, "approve")}>{acting === r.id ? "Saving…" : "Approve"}</button>
              <button type="button" disabled={acting === r.id} className="text-xs font-semibold px-2 py-1.5 disabled:opacity-50" style={{ color: "#fca5a5" }} onClick={() => act(r, "decline")}>Decline</button>
            </ReqLine>
          ))}</ul> : <p className="text-sm m-0" style={muted}>Nothing waiting.</p>}
        </section>
        {appr.people.length > 0 && (adding ? <LeaveForm today={mine.today} people={appr.people} onDone={r => asked(r, true)} onCancel={() => setAdding(false)} />
          : <button type="button" onClick={() => setAdding(true)} className="text-sm font-semibold" style={{ color: "var(--psg-blue-light, #93c5fd)" }}>+ Put in leave for someone</button>)}
        {appr.decided.length > 0 && <section className="space-y-2">
          <h2 className="text-sm font-semibold text-white m-0">You decided lately</h2>
          <ul className="space-y-2 list-none p-0 m-0">{appr.decided.map(r => (
            <ReqLine key={r.id} r={r} who>{r.status === "approved" && <button type="button" className="text-xs font-semibold" style={{ color: "#fca5a5" }} onClick={() => act(r, "cancel")}>Cancel</button>}</ReqLine>
          ))}</ul>
        </section>}
      </> : <p className="text-sm" style={muted}>Loading…</p>)}

      {tab === "people" && (ppl ? <>
        <div className="rounded-xl border p-4 flex flex-wrap gap-4 items-end" style={card}>
          <div><label className={lbl} style={muted} htmlFor="lv-ys">Leave year starts</label>
            <select id="lv-ys" style={{ ...inp, width: "auto" }} value={ppl.settings.yearStart} onChange={e => setSettings({ yearStart: Number(e.target.value) })}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>1 {m}</option>)}</select></div>
          <div><label className={lbl} style={muted} htmlFor="lv-def">Days a year (anyone not set)</label>
            <input id="lv-def" style={{ ...inp, width: 90 }} inputMode="decimal" defaultValue={ppl.settings.defaultAllowance} key={ppl.settings.defaultAllowance} onBlur={e => Number(e.target.value) !== ppl.settings.defaultAllowance && setSettings({ defaultAllowance: e.target.value })} /></div>
          <p className="text-xs m-0 flex-1 min-w-[200px]" style={muted}>Bank holidays are on top. Nobody named as an approver means the admins approve. This year: {ppl.year.label}.</p>
        </div>
        <div className="overflow-x-auto rounded-xl border" style={card}>
          <table className="w-full text-sm">
            <thead><tr style={muted} className="text-left text-[11px] uppercase tracking-wider">
              <th className="px-3 py-2">Person</th><th className="px-3 py-2">Days a year</th><th className="px-3 py-2">Approved by</th><th className="px-3 py-2 text-right">Approved</th><th className="px-3 py-2 text-right">Waiting</th><th className="px-3 py-2 text-right">Left</th>
            </tr></thead>
            <tbody>{ppl.people.map(p => (
              <tr key={p.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <td className="px-3 py-2 text-white">{p.name}<span className="block text-xs" style={muted}>{p.homeEntity ? p.homeEntity.shortName ?? p.homeEntity.name : p.email}</span></td>
                <td className="px-3 py-2"><input aria-label={`Days a year for ${p.name}`} style={{ ...inp, width: 80 }} inputMode="decimal" placeholder={num(ppl.settings.defaultAllowance)} defaultValue={p.leaveAllowance ?? ""} key={`a${p.id}:${p.leaveAllowance}`}
                  onBlur={e => (e.target.value === "" ? null : Number(e.target.value)) !== p.leaveAllowance && setPerson(p.id, { allowance: e.target.value })} /></td>
                <td className="px-3 py-2"><select aria-label={`Who approves ${p.name}'s leave`} style={{ ...inp, width: "auto", maxWidth: 200 }} value={p.leaveApproverId ?? ""} onChange={e => setPerson(p.id, { approverId: e.target.value })}>
                  <option value="">The admins</option>{ppl.people.filter(x => x.id !== p.id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
                <td className="px-3 py-2 text-right text-white">{num(p.summary?.approved ?? 0)}</td>
                <td className="px-3 py-2 text-right text-white">{num(p.summary?.pending ?? 0)}</td>
                <td className="px-3 py-2 text-right" style={{ color: (p.summary?.left ?? 0) < 0 ? "#fca5a5" : "#fff" }}>{p.summary?.left == null ? "—" : num(p.summary.left)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </> : <p className="text-sm" style={muted}>Loading…</p>)}
    </div>
  );
}
