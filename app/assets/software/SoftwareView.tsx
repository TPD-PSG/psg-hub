"use client";

// Assets stage 6 (15 Dec 2026): the software list, a tool's details to edit, and its seats.
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { PERIODS, SW_STATUS } from "@/lib/softwareCore";
import { useOptions } from "../AssetForm";
import { btn, btnMain, card, inp, lbl, muted, send } from "../ui";

type Seat = { id: number; userId: number | null; personName: string; addedAt: string; leaver: boolean };
type Tool = {
  id: number; name: string; vendor: string | null; entityId: number | null; supplierId: number | null; cost: number | null; monthly: number | null; period: string; renewsOn: string | null;
  ownerId: number | null; owner: string | null; status: string; cancelAfter: string | null; url: string | null; notes: string | null; renewal: string; seats: Seat[];
  billed?: { year: number; last: { amount: number; at: string } | null } | null; // stage 10: from its Sage supplier's bills
};
type Data = { list: Tool[]; seeValue: boolean; missing: number; monthlyTotal: number | null };
const RENEW_TONE: Record<string, string> = { passed: "#FFB4A8", soon: "#F2C46B", ok: "#7FE0A8", none: "#7F8BC2" };

function ToolForm({ t, seeValue, onData, onDone }: { t?: Tool; seeValue: boolean; onData: (d: Data) => void; onDone: () => void }) {
  const o = useOptions();
  const [f, setF] = useState({
    name: t?.name ?? "", vendor: t?.vendor ?? "", entityId: t?.entityId ? String(t.entityId) : "", ownerId: t?.ownerId ? String(t.ownerId) : "", renewsOn: t?.renewsOn?.slice(0, 10) ?? "",
    status: t?.status ?? "keep", cancelAfter: t?.cancelAfter ?? "", url: t?.url ?? "", notes: t?.notes ?? "", cost: t?.cost != null ? String(t.cost) : "", period: t?.period ?? "month", supplierId: t?.supplierId ? String(t.supplierId) : "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body: Record<string, unknown> = { ...f };
    if (!seeValue) { delete body.cost; delete body.period; }
    try { const j = await send(t ? `/api/assets/software/${t.id}` : "/api/assets/software", t ? "PATCH" : "POST", body); if (j) { onData(j); onDone(); } } finally { setBusy(false); }
  }
  return (
    <form onSubmit={save} className="grid gap-3 p-3 rounded-lg" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", background: "rgba(255,255,255,0.04)" }}>
      <label className={lbl}>Name<input value={f.name} onChange={set("name")} style={inp} required maxLength={120} /></label>
      <label className={lbl}>From (vendor)<input value={f.vendor} onChange={set("vendor")} style={inp} maxLength={120} /></label>
      <label className={lbl}>Company that pays
        <select value={f.entityId} onChange={set("entityId")} style={inp}><option value="">The group / not set</option>{o?.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </label>
      <label className={lbl}>Owner
        <select value={f.ownerId} onChange={set("ownerId")} style={inp}><option value="">No one yet</option>{o?.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </label>
      <label className={lbl}>Renews on<input type="date" value={f.renewsOn} onChange={set("renewsOn")} style={inp} /></label>
      {seeValue && <label className={lbl}>Cost before VAT (£)<input value={f.cost} onChange={set("cost")} inputMode="decimal" style={inp} /></label>}
      {seeValue && <label className={lbl}>Every<select value={f.period} onChange={set("period")} style={inp}>{Object.entries(PERIODS).map(([k, l]) => <option key={k} value={k}>{l.replace("a ", "")}</option>)}</select></label>}
      {seeValue && <label className={lbl}>Sage supplier<select value={f.supplierId} onChange={set("supplierId")} style={inp}><option value="">Not linked</option>{o?.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      <label className={lbl}>Status<select value={f.status} onChange={set("status")} style={inp}>{Object.entries(SW_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      {f.status === "cancel_after" && <label className={lbl}>Cancel after<input value={f.cancelAfter} onChange={set("cancelAfter")} placeholder="e.g. TeamTrack switch-off" style={inp} required maxLength={200} /></label>}
      <label className={lbl}>Web address<input value={f.url} onChange={set("url")} placeholder="https://" style={inp} maxLength={300} /></label>
      <label className={lbl} style={{ gridColumn: "1 / -1" }}>Notes<textarea value={f.notes} onChange={set("notes")} rows={2} style={inp} maxLength={2000} /></label>
      <span className="flex gap-2" style={{ gridColumn: "1 / -1" }}>
        <button type="submit" disabled={busy} style={btnMain}>{busy ? "Saving…" : t ? "Save" : "Add tool"}</button>
        <button type="button" onClick={onDone} style={btn}>Cancel</button>
      </span>
    </form>
  );
}

function Seats({ t, onData }: { t: Tool; onData: (d: Data) => void }) {
  const o = useOptions();
  const [who, setWho] = useState(""), [name, setName] = useState("");
  async function add() { const j = await send(`/api/assets/software/${t.id}/seats`, "POST", who ? { userId: Number(who) } : { personName: name }); if (j) { onData(j); setWho(""); setName(""); } }
  async function off(id: number) { const j = await send(`/api/assets/software/seats/${id}`, "DELETE"); if (j) onData(j); }
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm" style={muted}>{t.seats.length} seat{t.seats.length === 1 ? "" : "s"}{t.seats.length ? ": " : ""}
        {t.seats.map((s, i) => <span key={s.id}>{i ? ", " : ""}<span className="text-white">{s.personName}</span>{s.leaver && <span style={{ color: "#FFB4A8" }}> (left: take it off)</span>} <button type="button" onClick={() => void off(s.id)} className="underline text-xs" style={{ background: "none", border: 0, color: "#C9D2F0" }}>remove</button></span>)}
      </span>
      <span className="flex flex-wrap gap-2">
        <select value={who} onChange={e => setWho(e.target.value)} style={{ ...inp, width: 220 }} aria-label="Give a seat to"><option value="">Someone not on the Hub…</option>{o?.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        {!who && <input value={name} onChange={e => setName(e.target.value)} placeholder="Their name" style={{ ...inp, width: 180 }} aria-label="Their name" />}
        <button type="button" disabled={!who && !name.trim()} onClick={() => void add()} style={btn}>Add a seat</button>
      </span>
    </div>
  );
}

export default function SoftwareView() {
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<number | "new" | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    fetch("/api/assets/software").then(r => (r.ok ? r.json() : Promise.reject())).then(setD).catch(() => setFailed(true));
  }, []);
  if (failed) return <p className="text-sm" style={{ color: "#FFB4A8" }}>The software list didn&apos;t load. Refresh to try again.</p>;
  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <span className="text-sm" style={muted}>{d.list.length} tools{d.monthlyTotal != null ? ` · ${fmtMoney(d.monthlyTotal)} a month before VAT (not counting cancelled)` : ""}</span>
        {open !== "new" && <button type="button" onClick={() => { setOpen("new"); setEditing(true); }} style={btnMain}>Add a tool</button>}
      </div>
      {d.missing > 0 && <p className="text-sm m-0 rounded-lg border p-3" style={{ borderColor: "#8A5A00", color: "#FFF3D6", background: "rgba(138,90,0,0.25)" }}>{d.missing} tool{d.missing === 1 ? " needs its" : "s need their"} renewal date or owner. Open each and fill them in.</p>}
      {open === "new" && <ToolForm seeValue={d.seeValue} onData={setD} onDone={() => { setOpen(null); setEditing(false); }} />}
      {d.list.map(t => (
        <section key={t.id} className="rounded-lg border p-3 flex flex-col gap-2" style={{ ...card, opacity: t.status === "cancelled" ? 0.6 : 1 }}>
          <button type="button" onClick={() => { setOpen(open === t.id ? null : t.id); setEditing(false); }} className="flex flex-wrap justify-between gap-2 text-left" style={{ background: "none", border: 0, padding: 0 }} aria-expanded={open === t.id}>
            <span><strong className="text-white">{t.name}</strong>{t.vendor && <span style={muted}> · {t.vendor}</span>}<span className="block text-xs" style={muted}>{SW_STATUS[t.status as keyof typeof SW_STATUS] ?? t.status}{t.status === "cancel_after" && t.cancelAfter ? `: ${t.cancelAfter}` : ""} · {t.seats.length} seat{t.seats.length === 1 ? "" : "s"}{t.seats.some(s => s.leaver) ? " · a leaver's seat to take off" : ""}</span></span>
            <span className="text-sm text-right">
              <span style={{ color: RENEW_TONE[t.renewal] }}>{t.renewsOn ? `${t.renewal === "passed" ? "Renewed" : "Renews"} ${fmtDate(t.renewsOn)}` : "No renewal date"}</span>
              <span className="block text-xs" style={muted}>{t.owner ?? "No owner"}{t.cost != null ? ` · ${fmtMoney(t.cost)} ${PERIODS[t.period as keyof typeof PERIODS] ?? ""}` : ""}</span>
            </span>
          </button>
          {open === t.id && (editing ? <ToolForm t={t} seeValue={d.seeValue} onData={setD} onDone={() => setEditing(false)} /> : (
            <div className="flex flex-col gap-2">
              {t.notes && <p className="text-sm m-0 whitespace-pre-wrap" style={muted}>{t.notes}</p>}
              {t.billed && <p className="text-sm m-0 text-white">Billed in the last 12 months: <strong>{fmtMoney(t.billed.year)}</strong> before VAT{t.billed.last ? ` · last bill ${fmtMoney(t.billed.last.amount)} on ${fmtDate(t.billed.last.at)}` : ""}</p>}
              {d.seeValue && !t.supplierId && <p className="text-xs m-0" style={muted}>Link its Sage supplier (Change details) to see what its bills came to.</p>}
              {t.url && <a href={t.url} target="_blank" rel="noreferrer" className="text-sm" style={{ color: "#C9D2F0" }}>{t.url}</a>}
              <Seats t={t} onData={setD} />
              <span><button type="button" onClick={() => setEditing(true)} style={btn}>Change details</button></span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
