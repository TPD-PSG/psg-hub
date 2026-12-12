"use client";

// Replacing TeamTrack, stage 1b (7 Dec 2026): the locked "Private details" card on a crew profile.
// Nothing is fetched until you press Show, and every Show is logged. Directors and the named Finance
// people see and change everything; the PM of a job they're on sees medical and diet only.
import { useEffect, useState } from "react";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { showNi, type PrivateDetails } from "@/lib/crewPrivateCore";
import SupplierBankForm from "@/app/finance/SupplierBankForm";
import { confirmDialog } from "@/components/Dialogs";

type Log = { at: string; who: string; action: string; detail: string | null };
type Full = {
  access: "all"; details: PrivateDetails; unreadable?: boolean; updatedAt: string | null; updatedBy: string | null;
  supplier?: { id: number; name: string } | null;
  bank?: { accountName: string; sortCode: string; masked: string; recent: boolean; changedAt: string; byThemselves?: boolean; needsCheck?: boolean } | null;
  log: Log[];
};
type Medical = { access: "medical"; details: { medical: string | null; diet: string | null } };

const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const ACTION: Record<string, string> = { viewed: "looked at everything", viewed_medical: "looked at medical and diet", changed: "changed", link_sent: "emailed the details link to" };

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wide" style={muted}>{label}</dt>
      <dd className="text-sm text-white break-words whitespace-pre-wrap">{value || <span style={muted}>—</span>}</dd>
    </div>
  );
}

export default function CrewPrivatePanel({ crewId, name }: { crewId: number; name: string }) {
  const [access, setAccess] = useState<"all" | "medical" | "none" | null>(null);
  const [data, setData] = useState<Full | Medical | null>(null);
  const [edit, setEdit] = useState<PrivateDetails | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [bankForm, setBankForm] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [sent, setSent] = useState("");

  useEffect(() => {
    fetch(`/api/crew/${crewId}/private?peek=1`).then(r => r.json()).then(d => setAccess(d.access ?? "none")).catch(() => setAccess("none"));
  }, [crewId]);

  async function open() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/crew/${crewId}/private`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error ?? "Couldn't open them. Try again.");
      else setData(d);
    } finally {
      setBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/crew/${crewId}/private`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(edit) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't save. Try again."); return; }
      setData(prev => (prev && prev.access === "all" ? { ...prev, ...d } : d));
      setEdit(null);
    } finally {
      setBusy(false);
    }
  }

  async function link(body: unknown) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/crew/${crewId}/supplier`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't work. Try again."); return; }
      await open();
    } finally {
      setBusy(false);
    }
  }

  // Send them a fresh link to fill in their own details (8 Dec 2026)
  async function sendLink() {
    if (!await confirmDialog(`Email ${name} a link to add their private details? It works for 14 days, and any older link stops working.`, { confirmLabel: "Send link" })) return;
    setBusy(true);
    setError("");
    setSent("");
    try {
      const r = await fetch(`/api/crew/${crewId}/private`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "send_link" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't send. Try again."); return; }
      setSent(d.emailed ? `Sent to ${d.email}. The link works until ${fmtDate(d.until.slice(0, 10))}.` : `A new link is ready, but the email couldn't be sent from here. Try again later.`);
      if (data && data.access === "all") await open();
    } finally {
      setBusy(false);
    }
  }
  const sendButton = access === "all" && (
    <div className="flex items-center gap-3 flex-wrap text-sm">
      <button onClick={sendLink} disabled={busy} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">✉ Send the details link again</button>
      {sent && <span role="status" className="text-green-300">{sent}</span>}
    </div>
  );

  const head = (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <h2 className="font-semibold text-white">🔒 Private details</h2>
      {data && <button onClick={() => { setData(null); setEdit(null); setBankForm(false); }} className="text-sm text-blue-400 hover:text-blue-300">Hide</button>}
    </div>
  );
  const wrap = (body: React.ReactNode) => (
    <section className="rounded-lg border p-4 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      {head}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {body}
      {sendButton}
    </section>
  );

  if (access === null) return wrap(<p className="text-sm" style={muted}>Checking…</p>);
  if (access === "none") return wrap(<p className="text-sm" style={muted}>Bank, NI, date of birth, passport, medical, diet and next of kin are locked. Only directors and the Finance people named in Admin can see them; the PM of a job {name} is on sees medical and diet.</p>);

  if (!data) {
    return wrap(
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={open} disabled={busy} className="text-white px-3 py-2 rounded text-sm disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
          {busy ? "Opening…" : access === "all" ? "Show private details" : "Show medical and diet"}
        </button>
        <span className="text-xs" style={muted}>Opening them is logged with your name.</span>
      </div>,
    );
  }

  if (data.access === "medical") {
    return wrap(
      <dl className="grid gap-3 sm:grid-cols-2">
        <Row label="Medical" value={data.details.medical} />
        <Row label="Diet" value={data.details.diet} />
        <p className="sm:col-span-2 text-xs" style={muted}>You see these because you&apos;re the PM of a job {name} is on.</p>
      </dl>,
    );
  }

  const d = data.details;
  if (edit) {
    const f = (k: keyof PrivateDetails, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
      <label className="text-sm space-y-1" style={muted}>{label}
        <input className={inp} style={inpStyle} value={edit[k] ?? ""} onChange={e => setEdit(x => x && { ...x, [k]: e.target.value })} {...props} />
      </label>
    );
    return wrap(
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        {f("dateOfBirth", "Date of birth", { type: "date" })}
        {f("niNumber", "National Insurance number", { placeholder: "AB 12 34 56 C", maxLength: 13 })}
        {f("passportNumber", "Passport number", { maxLength: 20 })}
        {f("passportNationality", "Nationality", { maxLength: 40 })}
        {f("passportExpiry", "Passport runs out", { type: "date" })}
        <span />
        <label className="text-sm space-y-1 sm:col-span-2" style={muted}>Medical (anything we should know on a job)
          <textarea rows={2} className={inp} style={inpStyle} value={edit.medical ?? ""} onChange={e => setEdit(x => x && { ...x, medical: e.target.value })} maxLength={1000} />
        </label>
        <label className="text-sm space-y-1 sm:col-span-2" style={muted}>Diet
          <input className={inp} style={inpStyle} value={edit.diet ?? ""} onChange={e => setEdit(x => x && { ...x, diet: e.target.value })} maxLength={300} placeholder="e.g. vegetarian, nut allergy" />
        </label>
        {f("kinName", "Next of kin", { maxLength: 80 })}
        {f("kinRelationship", "Relationship", { maxLength: 40 })}
        {f("kinPhone", "Their phone", { type: "tel", maxLength: 30 })}
        <div className="sm:col-span-2 flex gap-3">
          <button disabled={busy} className="text-white px-4 py-2 rounded text-sm disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" onClick={() => setEdit(null)} className="border px-4 py-2 rounded text-sm" style={{ borderColor: "var(--psg-card-border)", ...muted }}>Cancel</button>
        </div>
      </form>,
    );
  }

  return wrap(
    <div className="space-y-4">
      {data.unreadable && <p className="text-sm text-red-300">The saved details can&apos;t be opened. The Hub&apos;s secret key may have changed.</p>}
      <dl className="grid gap-3 sm:grid-cols-3">
        <Row label="Date of birth" value={d.dateOfBirth && fmtDate(d.dateOfBirth)} />
        <Row label="NI number" value={showNi(d.niNumber)} />
        <Row label="Passport" value={[d.passportNumber, d.passportNationality, d.passportExpiry && `runs out ${fmtDate(d.passportExpiry)}`].filter(Boolean).join(" · ")} />
        <Row label="Medical" value={d.medical} />
        <Row label="Diet" value={d.diet} />
        <Row label="Next of kin" value={[d.kinName, d.kinRelationship && `(${d.kinRelationship})`, d.kinPhone].filter(Boolean).join(" ")} />
      </dl>
      <div className="flex items-center gap-3 flex-wrap">
        {!data.unreadable && <button onClick={() => setEdit({ ...d })} className="text-sm text-blue-400 hover:text-blue-300">Change</button>}
        {data.updatedAt && <span className="text-xs" style={muted}>Last changed {fmtDateTime(data.updatedAt)}{data.updatedBy ? ` by ${data.updatedBy}` : ""}</span>}
      </div>

      {/* Bank: one place, Finance's supplier record */}
      <div className="border-t pt-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
        <h3 className="text-xs font-semibold uppercase tracking-widest" style={muted}>Bank</h3>
        {!data.supplier ? (
          <div className="flex items-center gap-3 flex-wrap text-sm">
            <span style={muted}>Bank details are kept on the supplier record Finance pays them through. None linked yet. They can add their own on the private details link or in the crew app, and one is set up for them.</span>
            <button onClick={() => link({ create: true })} disabled={busy} className="text-blue-400 hover:text-blue-300">Set up a supplier record</button>
          </div>
        ) : (
          <div className="text-sm space-y-1">
            <p className="text-white">
              Paid as {data.supplier.name}
              {data.bank ? <span style={muted}> · {data.bank.accountName} · {data.bank.sortCode} {data.bank.masked}</span> : <span style={muted}> · no bank details yet</span>}
            </p>
            {data.bank?.needsCheck
              ? <p className="text-xs text-yellow-300">{data.bank.byThemselves ? `${name} typed these in themselves on ${fmtDate(data.bank.changedAt)}.` : `Changed ${fmtDate(data.bank.changedAt)} and not checked yet.`} Ring them on a number you already had to check, then open Change bank details › Mark as checked by phone. They&apos;re left out of the Wise file until then.</p>
              : data.bank?.recent && <p className="text-xs text-yellow-300">Changed {fmtDate(data.bank.changedAt)}. Check it with them by phone before paying.</p>}
            {!data.bank && <p className="text-xs" style={muted}>They can add their own on the private details link or in the crew app (Me › Bank details).</p>}
            <div className="flex gap-4">
              <button onClick={() => setBankForm(true)} className="text-blue-400 hover:text-blue-300">{data.bank ? "Change bank details" : "Add bank details"}</button>
              <button onClick={() => link({ supplierId: null })} disabled={busy} className="text-xs" style={muted}>Unlink</button>
            </div>
            {bankForm && <SupplierBankForm supplierId={data.supplier.id} party={data.supplier.name} onClose={() => setBankForm(false)} onSaved={() => { setBankForm(false); void open(); }} />}
          </div>
        )}
      </div>

      {/* Who has looked */}
      <div className="border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
        <button onClick={() => setShowLog(s => !s)} className="text-xs text-blue-400">{showLog ? "Hide" : "Show"} who has looked ({data.log.length})</button>
        {showLog && (
          <ul className="mt-2 space-y-1 text-xs" style={muted}>
            {data.log.map((l, i) => <li key={i}>{fmtDateTime(l.at)}: {l.who} {ACTION[l.action] ?? l.action}{l.detail ? ` (${l.detail})` : ""}</li>)}
          </ul>
        )}
      </div>
    </div>,
  );
}
