"use client";

// Group H&S stage 4 (board 5, 10 Dec 2026): every person × every ticket type, from the records the Hub
// already keeps; what's needed (by skill, which blocks crew bookings, or by company); what's expiring.
// Admins and the group H&S leads change the ticket types and needs, and keep staff tickets here.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { CELL_LABEL, type CellState } from "@/lib/hsTrainingCore";
import type { TrainingMatrix } from "@/lib/hsTraining";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const CELL: Record<CellState, { background: string; color: string }> = {
  ok: { background: "#123B2C", color: "#7FE0A8" }, expiring: { background: "#2A2410", color: "#F2C46B" },
  expired: { background: "#22273A", color: "#9AA3BF" }, need: { background: "#3A1820", color: "#FFB4A8" }, none: { background: "transparent", color: "#4A5480" },
};
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "no expiry");
type Person = TrainingMatrix["people"][number];

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(d.error ?? "That didn't work"); return null; }
  return d;
}

export default function TrainingView({ data, code }: { data: TrainingMatrix; code: string | null }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [gapsOnly, setGapsOnly] = useState(false);
  const [person, setPerson] = useState<Person | null>(null);
  const [adding, setAdding] = useState<Person | null | "pick">(null);
  const [typesOpen, setTypesOpen] = useState(false);
  const edit = data.me.edit;
  const people = useMemo(() => data.people.filter(p =>
    (!code || p.companies.includes(code)) && (!q || p.name.toLowerCase().includes(q.toLowerCase()))
    && (!gapsOnly || Object.values(p.cells).some(c => c.state === "need" || c.state === "expiring"))), [data.people, code, q, gapsOnly]);
  const companyName = (c: string) => data.companies.find(x => x.code === c)?.name ?? c;
  const needCount = data.people.filter(p => (!code || p.companies.includes(code)) && Object.values(p.cells).some(c => c.state === "need")).length;
  const expiring = data.expiring.filter(e => !code || data.people.find(p => p.key === e.key)?.companies.includes(code));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm m-0 mr-auto" style={muted}>What each person holds, what their role needs, and what&apos;s about to run out. Crew and freelancers&apos; tickets come from their crew record; nothing is copied.</p>
        {edit && <button type="button" onClick={() => setTypesOpen(true)} className="text-sm font-bold px-3 py-1.5" style={outline}>Ticket types</button>}
        {edit && <button type="button" onClick={() => setAdding("pick")} className="text-sm font-bold px-3 py-1.5" style={primary}>Add a ticket</button>}
      </div>

      <section className="rounded-xl border px-4 py-3" style={card} aria-label="Tickets matrix">
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search names" aria-label="Search names" className={`${field} max-w-xs`} style={fieldStyle} />
          <label className="text-xs flex items-center gap-1.5" style={muted}><input type="checkbox" checked={gapsOnly} onChange={e => setGapsOnly(e.target.checked)} />Only people missing or about to lose a ticket</label>
          <span className="text-xs ml-auto" style={muted}>{people.length} {people.length === 1 ? "person" : "people"}{needCount ? ` · ${needCount} missing a needed ticket` : ""}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="text-sm border-separate" style={{ borderSpacing: "4px 0", minWidth: 280 + data.types.length * 84 }}>
            <thead>
              <tr className="text-[11px] align-bottom" style={muted}>
                <th className="text-left font-bold py-1.5 pr-2 sticky left-0" style={{ backgroundColor: "var(--psg-card-bg)", minWidth: 170 }}>Person</th>
                <th className="text-left font-bold py-1.5 pr-2" style={{ minWidth: 110 }}>Company</th>
                {data.types.map(t => <th key={t.id} className="font-bold py-1.5 text-center" style={{ minWidth: 80 }}>{t.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {people.map(p => (
                <tr key={p.key}>
                  <td className="py-1.5 pr-2 sticky left-0" style={{ backgroundColor: "var(--psg-card-bg)", borderTop: "1px solid var(--psg-card-border)" }}>
                    <button type="button" onClick={() => setPerson(p)} className="font-bold text-white text-left hover:underline">{p.name}</button>
                    {p.kind !== "crew" && <span className="block text-[11px]" style={muted}>{p.kind === "user" ? "Staff" : "TWS staff"}</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-xs" style={{ ...muted, borderTop: "1px solid var(--psg-card-border)" }}>{p.companies.join(", ")}</td>
                  {data.types.map(t => {
                    const c = p.cells[t.id];
                    return (
                      <td key={t.id} className="py-1.5" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                        <span className="block text-center text-[11px] font-extrabold py-1.5" style={CELL[c.state]}
                          title={c.title ? `${c.title}: ${c.expiresAt ? `runs out ${day(c.expiresAt)}` : "no expiry"}` : c.state === "need" ? "Needed for their role or company, and missing" : undefined}>
                          {CELL_LABEL[c.state]}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {!people.length && <tr><td colSpan={2 + data.types.length} className="py-4 text-sm" style={muted}>{data.people.length ? "Nobody matches." : "Nobody yet: people come from the crew directory and the staff list."}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-4 text-xs mt-3" style={muted}>
          {(["ok", "expiring", "expired", "need"] as CellState[]).map(s => (
            <span key={s}><span className="px-2 py-0.5 font-bold mr-1.5" style={CELL[s]}>{CELL_LABEL[s]}</span>{{ ok: "in date", expiring: "runs out within 60 days", expired: "ran out (not needed)", need: "needed for their role or company, missing or run out", none: "" }[s]}</span>
          ))}
          <span>– not held, not needed</span>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2 items-start">
        <NeedsPanel data={data} onChange={() => router.refresh()} />
        <section className="rounded-xl border px-4 py-3" style={card} aria-label="Expiring soon">
          <h2 className="text-base font-extrabold text-white m-0 mb-2">Expiring soon</h2>
          {expiring.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px]" style={muted}><th className="font-bold pb-1">Who</th><th className="font-bold pb-1">Ticket</th><th className="font-bold pb-1">Runs out</th></tr></thead>
              <tbody>{expiring.map((e, i) => (
                <tr key={i} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                  <td className="py-1.5 pr-2 text-white">{e.who}</td><td className="py-1.5 pr-2">{e.ticket}</td>
                  <td className="py-1.5 whitespace-nowrap" style={{ color: e.left < 0 ? "#FFB4A8" : "#F2C46B" }}>{day(e.at)}{e.left < 0 ? " (ran out)" : ""}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="text-sm m-0" style={muted}>Nothing runs out in the next 60 days.</p>}
          <p className="text-xs mt-2 mb-0" style={muted}>Reminders go 60, 30 and 0 days before, to the person and the H&amp;S leads (and to the Crew area for crew tickets).</p>
        </section>
      </div>

      {person && <PersonModal p={person} data={data} companyName={companyName} onClose={() => setPerson(null)} onAdd={() => { setAdding(person); setPerson(null); }} onChange={() => { setPerson(null); router.refresh(); }} />}
      {adding && <AddTicket data={data} who={adding === "pick" ? null : adding} onClose={() => setAdding(null)} onDone={() => { setAdding(null); router.refresh(); }} />}
      {typesOpen && <TypesModal data={data} onClose={() => setTypesOpen(false)} onChange={() => router.refresh()} />}
    </div>
  );
}

function NeedsPanel({ data, onChange }: { data: TrainingMatrix; onChange: () => void }) {
  const [typeId, setTypeId] = useState("");
  const [target, setTarget] = useState("");
  const typeName = (id: number) => data.types.find(t => t.id === id)?.name ?? "";
  const bySkill = data.needs.filter(n => n.skillId), byCompany = data.needs.filter(n => n.companyId);
  async function add() {
    const [kind, id] = target.split(":");
    if (await send("/api/hs/training/needs", "POST", { typeId: Number(typeId), [kind === "s" ? "skillId" : "companyId"]: Number(id) })) { setTarget(""); onChange(); }
  }
  const remove = async (id: number) => { if (await send(`/api/hs/training/needs?id=${id}`, "DELETE")) onChange(); };
  const line = (n: TrainingMatrix["needs"][number], who: string) => (
    <li key={n.id} className="flex items-center gap-2 py-1.5" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
      <span className="text-white">{who}</span><span style={muted}>needs</span><strong className="text-white">{typeName(n.typeId)}</strong>
      {data.me.edit && <button type="button" onClick={() => remove(n.id)} className="ml-auto text-xs" style={muted} aria-label={`Remove: ${who} needs ${typeName(n.typeId)}`}>Remove</button>}
    </li>
  );
  return (
    <section className="rounded-xl border px-4 py-3" style={card} aria-label="Needed tickets">
      <h2 className="text-base font-extrabold text-white m-0 mb-1">Needed tickets</h2>
      <p className="text-xs m-0 mb-2" style={muted}>By skill: crew booked on a role that names the skill must hold the ticket, in date to the last day booked, or they can&apos;t be booked on it. By company: everyone working there; shown as Need on the matrix.</p>
      {bySkill.length + byCompany.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing set yet.</p> : (
        <ul className="list-none p-0 m-0 text-sm">
          {bySkill.map(n => line(n, n.skill ?? "A skill no longer on the list"))}
          {byCompany.map(n => line(n, `Everyone at ${data.companies.find(c => c.code === n.company)?.name ?? n.company}`))}
        </ul>
      )}
      {data.me.edit && (
        <div className="flex flex-wrap gap-2 mt-3">
          <select value={target} onChange={e => setTarget(e.target.value)} aria-label="Who needs it" className={`${field} flex-1 min-w-[10rem]`} style={fieldStyle}>
            <option value="">Who needs it…</option>
            <optgroup label="A skill (blocks crew bookings)">{data.skills.map(s => <option key={s.id} value={`s:${s.id}`}>{s.group}: {s.name}</option>)}</optgroup>
            <optgroup label="Everyone at a company">{data.companies.map(c => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}</optgroup>
          </select>
          <select value={typeId} onChange={e => setTypeId(e.target.value)} aria-label="Ticket" className={`${field} flex-1 min-w-[8rem]`} style={fieldStyle}>
            <option value="">Ticket…</option>
            {data.types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button type="button" disabled={!typeId || !target} onClick={add} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>Add</button>
        </div>
      )}
    </section>
  );
}

function PersonModal({ p, data, companyName, onClose, onAdd, onChange }: { p: Person; data: TrainingMatrix; companyName: (c: string) => string; onClose: () => void; onAdd: () => void; onChange: () => void }) {
  const needed = data.types.filter(t => p.cells[t.id].state === "need").map(t => t.name);
  async function remove(id: number) {
    if (!(await confirmDialog("Remove this ticket?"))) return;
    if (await send(`/api/hs/training/tickets/${id}`, "DELETE")) onChange();
  }
  const [renewing, setRenewing] = useState<number | null>(null);
  const [newDate, setNewDate] = useState("");
  async function renew(id: number) {
    if (newDate && await send(`/api/hs/training/tickets/${id}`, "PATCH", { expiresAt: newDate })) onChange();
  }
  const seen = new Set<string>();
  const tickets = p.tickets.filter(t => !seen.has(`${t.source}${t.id}`) && seen.add(`${t.source}${t.id}`));
  return (
    <Modal onClose={onClose} title={p.name}>
      <div className="space-y-3 text-sm">
        <p className="m-0" style={muted}>{p.companies.map(companyName).join(", ")} · {p.kind === "crew" ? "crew directory" : p.kind === "user" ? "PSG staff" : "TWS staff"}</p>
        {needed.length > 0 && <p className="m-0 text-red-300">Missing a needed ticket: {needed.join(", ")}.</p>}
        {tickets.length ? (
          <ul className="list-none p-0 m-0">{tickets.map(t => (
            <li key={`${t.source}${t.id}`} className="flex flex-wrap items-center gap-2 py-1.5" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
              <span className="text-white">{t.title}</span><span className="text-xs" style={muted}>({t.type}) · runs out {day(t.expiresAt)}</span>
              {t.source === "staff" && data.me.edit && <span className="ml-auto flex gap-3 text-xs">{renewing === t.id
                ? <><input type="date" value={newDate} onChange={e => setNewDate(e.target.value)} aria-label="New expiry date" className="text-xs rounded px-1 border" style={fieldStyle} /><button type="button" disabled={!newDate} onClick={() => renew(t.id)} className="text-blue-300 disabled:opacity-50">Save</button></>
                : <button type="button" onClick={() => { setRenewing(t.id); setNewDate(""); }} className="text-blue-300">Renewed</button>}<button type="button" onClick={() => remove(t.id)} style={muted}>Remove</button></span>}
            </li>
          ))}</ul>
        ) : <p className="m-0" style={muted}>No tickets on record.</p>}
        <div className="flex gap-2 justify-end">
          {p.kind === "crew" && p.href && <Link href={p.href} className="text-sm font-bold px-3 py-1.5" style={outline}>Open their crew record</Link>}
          {p.kind !== "crew" && data.me.edit && <button type="button" onClick={onAdd} className="text-sm font-bold px-3 py-1.5" style={primary}>Add a ticket</button>}
        </div>
        {p.kind === "crew" && <p className="text-xs m-0" style={muted}>Crew and freelancers&apos; tickets are added on their crew record (or by them in the crew app).</p>}
      </div>
    </Modal>
  );
}

function AddTicket({ data, who, onClose, onDone }: { data: TrainingMatrix; who: Person | null; onClose: () => void; onDone: () => void }) {
  const staff = data.people.filter(p => p.kind !== "crew");
  const [key, setKey] = useState(who?.key ?? "");
  const [typeId, setTypeId] = useState("");
  const [title, setTitle] = useState(""), [number, setNumber] = useState(""), [issuedAt, setIssuedAt] = useState(""), [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    const p = staff.find(x => x.key === key);
    if (!p) return;
    setBusy(true);
    const d = await send("/api/hs/training/tickets", "POST", { typeId: Number(typeId), [p.kind === "user" ? "userId" : "staffProfileId"]: p.id, title, number, issuedAt, expiresAt });
    setBusy(false);
    if (d) onDone();
  }
  return (
    <Modal onClose={onClose} title="Add a ticket">
      <div className="space-y-3 text-sm">
        <p className="m-0 text-xs" style={muted}>For staff who aren&apos;t in the crew directory. Crew and freelancers&apos; tickets go on their crew record.</p>
        <label className="block"><span className="text-xs" style={muted}>Who</span>
          <select value={key} onChange={e => setKey(e.target.value)} className={field} style={fieldStyle}><option value="">Pick…</option>{staff.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
        <label className="block"><span className="text-xs" style={muted}>Ticket</span>
          <select value={typeId} onChange={e => setTypeId(e.target.value)} className={field} style={fieldStyle}><option value="">Pick…</option>{data.types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="block"><span className="text-xs" style={muted}>As on the card (optional)</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="e.g. IPAF 3a and 3b" className={field} style={fieldStyle} /></label>
        <div className="grid grid-cols-3 gap-2">
          <label className="block"><span className="text-xs" style={muted}>Number</span><input value={number} onChange={e => setNumber(e.target.value)} maxLength={60} className={field} style={fieldStyle} /></label>
          <label className="block"><span className="text-xs" style={muted}>Issued</span><input type="date" value={issuedAt} onChange={e => setIssuedAt(e.target.value)} className={field} style={fieldStyle} /></label>
          <label className="block"><span className="text-xs" style={muted}>Runs out</span><input type="date" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} className={field} style={fieldStyle} /></label>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="text-sm px-3 py-1.5" style={muted}>Cancel</button>
          <button type="button" disabled={busy || !key || !typeId} onClick={save} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>{busy ? "Saving…" : "Add"}</button>
        </div>
      </div>
    </Modal>
  );
}

function TypesModal({ data, onClose, onChange }: { data: TrainingMatrix; onClose: () => void; onChange: () => void }) {
  const [rows, setRows] = useState(data.types.map(t => ({ ...t })));
  const [name, setName] = useState(""), [words, setWords] = useState("");
  const set = (id: number, k: "name" | "kinds" | "words", v: string) => setRows(r => r.map(x => (x.id === id ? { ...x, [k]: v } : x)));
  async function save(id: number) { const t = rows.find(x => x.id === id)!; if (await send(`/api/hs/training/types/${id}`, "PATCH", { name: t.name, kinds: t.kinds, words: t.words })) onChange(); }
  async function archive(id: number) { if (await confirmDialog("Take this ticket off the matrix? It stops being needed for anything; tickets already held are kept.") && await send(`/api/hs/training/types/${id}`, "PATCH", { archived: true })) { setRows(r => r.filter(x => x.id !== id)); onChange(); } }
  async function add() { const d = await send("/api/hs/training/types", "POST", { name, words }); if (d) { setRows(r => [...r, { id: d.id, name, kinds: "", words }]); setName(""); setWords(""); onChange(); } }
  return (
    <Modal onClose={onClose} title="Ticket types">
      <div className="space-y-3 text-sm">
        <p className="m-0 text-xs" style={muted}>The matrix columns. A crew ticket counts as one of these when its kind matches (first_aid, ipaf, pasma, fire…) or its title contains one of the words, e.g. &quot;telehandler&quot;.</p>
        <div className="space-y-2 max-h-[50vh] overflow-y-auto">
          {rows.map(t => (
            <div key={t.id} className="grid grid-cols-[1fr_1fr_1.4fr_auto_auto] gap-2 items-center">
              <input value={t.name} onChange={e => set(t.id, "name", e.target.value)} aria-label="Name" className={field} style={fieldStyle} />
              <input value={t.kinds} onChange={e => set(t.id, "kinds", e.target.value)} aria-label="Kinds" placeholder="kinds" className={field} style={fieldStyle} />
              <input value={t.words} onChange={e => set(t.id, "words", e.target.value)} aria-label="Words in the title" placeholder="words in the title" className={field} style={fieldStyle} />
              <button type="button" onClick={() => save(t.id)} className="text-xs text-blue-300">Save</button>
              <button type="button" onClick={() => archive(t.id)} className="text-xs" style={muted}>Archive</button>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_1.4fr_auto] gap-2 items-center pt-2" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="New ticket, e.g. Harness" aria-label="New ticket name" className={field} style={fieldStyle} />
          <input value={words} onChange={e => setWords(e.target.value)} placeholder="words in the title" aria-label="New ticket words" className={field} style={fieldStyle} />
          <button type="button" disabled={!name.trim()} onClick={add} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>Add</button>
        </div>
      </div>
    </Modal>
  );
}
