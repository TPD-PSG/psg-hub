"use client";

// CDM appointment letters on a show's H&S pack (13 Dec 2026). Usually the producer is client, principal
// designer and principal contractor; a letter is made when a contract makes us principal designer or
// principal contractor, or when we appoint contractors and designers. Drafted from the wording for its
// kind, sent to the other party to sign on a link, then countersigned by a director.
import { useCallback, useEffect, useState } from "react";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import SignaturePad from "@/components/SignaturePad";
import { CDM_FIELDS, CDM_KINDS, CDM_KIND_LABEL, CDM_KIND_SHORT, CDM_STATUS_LABEL, clientAppoints, type CdmKind } from "@/lib/hsCdmCore";
import type { CdmLetterRow } from "@/lib/hsCdm";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const good = { background: "#123B2C", color: "#7FE0A8" }, wait = { background: "#2A2410", color: "#F2C46B" }, draft = { background: "#1E2A55", color: "#C9D2F0" };
const chip = (s: string) => (s === "signed" ? good : s === "draft" ? draft : wait);
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** What the work usually is, as a starting point for each kind. */
const SCOPE: Record<CdmKind, string> = {
  pc: "The get-in, fit-up and get-out of the set, production equipment and any temporary structures at each venue.",
  pd: "The design of the set, production equipment and any temporary structures, including how they are built, fitted up, toured and got out.",
  contractor: "",
  designer: "",
};

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(j.problems?.length > 1 ? `${j.error}\n\n${(j.problems as string[]).slice(1, 6).join("\n")}` : j.error ?? "That didn't work"); return null; }
  return j;
}

async function savePdf(id: number) {
  const r = await fetch(`/api/hs/cdm-letters/${id}/pdf`);
  if (!r.ok) { await alertDialog("That didn't make the PDF"); return; }
  const [{ buildCdmPdf }, { fetchLogoAsset }] = await Promise.all([import("@/lib/hsCdmPdf"), import("@/lib/exports")]);
  buildCdmPdf(await r.json(), await fetchLogoAsset()).save(`CDM-appointment-${id}.pdf`);
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="block text-xs font-bold mb-1" style={muted}>{label}</span>{children}</label>;
}

type Details = { kind: CdmKind; partyName: string; partyContact: string; partyEmail: string; clientName: string; scope: string; startDate: string; endDate: string };

function DetailFields({ v, set }: { v: Details; set: (v: Details) => void }) {
  const ch = (k: keyof Details) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ ...v, [k]: e.target.value });
  const theirs = clientAppoints(v.kind) ? "The client (the producer)" : `The ${CDM_KIND_SHORT[v.kind].toLowerCase()}`;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={`${theirs}: company or name`}><input className={field} style={fieldStyle} value={v.partyName} maxLength={200} onChange={ch("partyName")} /></Field>
      <Field label="Their contact (who signs)"><input className={field} style={fieldStyle} value={v.partyContact} maxLength={200} onChange={ch("partyContact")} /></Field>
      <Field label="Their email (for the signing link)"><input type="email" className={field} style={fieldStyle} value={v.partyEmail} maxLength={200} onChange={ch("partyEmail")} /></Field>
      {!clientAppoints(v.kind) && <Field label="The client (the producer)"><input className={field} style={fieldStyle} value={v.clientName} maxLength={200} onChange={ch("clientName")} /></Field>}
      <div className="sm:col-span-2"><Field label="The work it covers"><textarea className={field} style={fieldStyle} rows={2} value={v.scope} maxLength={2000} onChange={ch("scope")} /></Field></div>
      <Field label="From"><input type="date" className={field} style={fieldStyle} value={v.startDate} onChange={ch("startDate")} /></Field>
      <Field label="To"><input type="date" className={field} style={fieldStyle} value={v.endDate} onChange={ch("endDate")} /></Field>
    </div>
  );
}

function NewLetter({ packId, onClose, onDone }: { packId: number; onClose: () => void; onDone: (l: CdmLetterRow) => void }) {
  const [v, setV] = useState<Details>({ kind: "pc", partyName: "", partyContact: "", partyEmail: "", clientName: "", scope: SCOPE.pc, startDate: "", endDate: "" });
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body: Record<string, unknown> = { ...v };
    if (!v.startDate && !v.endDate) { delete body.startDate; delete body.endDate; } // the production's dates
    const j = await send(`/api/hs/show-packs/${packId}/cdm`, "POST", body);
    setBusy(false);
    if (j) onDone(j);
  }
  return (
    <Modal title="New CDM appointment letter" onClose={onClose}>
      <form onSubmit={go} className="space-y-3">
        <Field label="Which letter">
          <select className={field} style={fieldStyle} value={v.kind} onChange={e => { const k = e.target.value as CdmKind; setV({ ...v, kind: k, scope: v.scope === SCOPE[v.kind] ? SCOPE[k] : v.scope }); }}>
            {CDM_KINDS.map(k => <option key={k} value={k}>{CDM_KIND_LABEL[k]}</option>)}
          </select>
        </Field>
        <DetailFields v={v} set={setV} />
        <p className="text-xs m-0" style={muted}>The letter is drafted from the wording for this kind, with these details, the production and its venues filled in. Leave the dates empty to use the production&apos;s. You can change the letter before it&apos;s sent.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm" style={outline}>Cancel</button>
          <button type="submit" disabled={busy} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Drafting…" : "Draft the letter"}</button>
        </div>
      </form>
    </Modal>
  );
}

function LetterView({ l, admin, onClose, onChanged }: { l: CdmLetterRow; admin: boolean; onClose: () => void; onChanged: (keepOpen: boolean) => void }) {
  const [v, setV] = useState<Details>({ kind: l.kind, partyName: l.partyName, partyContact: l.partyContact ?? "", partyEmail: l.partyEmail ?? "", clientName: l.clientName ?? "", scope: l.scope ?? "", startDate: l.startDate ?? "", endDate: l.endDate ?? "" });
  const [body, setBody] = useState(l.body);
  const [message, setMessage] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = body !== l.body || v.partyName !== l.partyName || v.partyContact !== (l.partyContact ?? "") || v.partyEmail !== (l.partyEmail ?? "") || v.clientName !== (l.clientName ?? "") || v.scope !== (l.scope ?? "") || v.startDate !== (l.startDate ?? "") || v.endDate !== (l.endDate ?? "");

  async function save() {
    setBusy(true);
    const { kind: _k, ...rest } = v; void _k;
    const j = await send(`/api/hs/cdm-letters/${l.id}`, "PATCH", { ...rest, body });
    setBusy(false);
    if (j) onChanged(true);
    return !!j;
  }
  async function act(action: string, extra?: Record<string, unknown>) {
    if (action === "send" && dirty && !(await save())) return;
    if (action === "take_back" && !(await confirmDialog(l.status === "party_signed" ? "Take it back to edit? Their signature comes off and the link stops working: you'll send it again." : "Take it back to edit? The signing link stops working: you'll send it again."))) return;
    setBusy(true);
    const j = await send(`/api/hs/cdm-letters/${l.id}/action`, "POST", { action, ...extra });
    setBusy(false);
    if (!j) return;
    if (action === "send" && !j.emailed) await alertDialog(`It's ready to sign, but the email didn't go (email may not be set up for that address). Send them this link:\n\n${j.link}`);
    if (action === "countersign" && !j.emailed) await alertDialog("Countersigned. The signed copy couldn't be emailed to them: save the PDF and send it.");
    onChanged(action !== "countersign");
  }
  async function remove() {
    if (!(await confirmDialog("Delete this letter? This can't be undone."))) return;
    if (await send(`/api/hs/cdm-letters/${l.id}`, "DELETE")) { onChanged(false); onClose(); }
  }
  async function copy() {
    if (!l.link) return;
    try { await navigator.clipboard.writeText(l.link); await alertDialog("Link copied"); } catch { await alertDialog(l.link); }
  }

  return (
    <Modal title={`${CDM_KIND_SHORT[l.kind]}: ${l.partyName}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold px-2 py-0.5" style={chip(l.status)}>{CDM_STATUS_LABEL[l.status] ?? l.status}</span>
          <span className="text-xs" style={muted}>{CDM_KIND_LABEL[l.kind]}{l.sentAt ? ` · sent ${day(l.sentAt)}${l.emailed ? " by email" : " (not emailed)"}` : ""}</span>
          <button type="button" onClick={() => savePdf(l.id)} className="ml-auto text-xs text-blue-300 hover:underline bg-transparent">Save as PDF</button>
        </div>

        {l.status === "draft" ? (
          <>
            <DetailFields v={v} set={setV} />
            <Field label="The letter">
              <textarea className={`${field} font-mono`} style={{ ...fieldStyle, fontSize: 12.5, lineHeight: 1.5 }} rows={16} value={body} onChange={e => setBody(e.target.value)} />
            </Field>
            <p className="text-xs m-0" style={muted}>Changing the details above doesn&apos;t rewrite the letter: change both. Anything in [square brackets] still needs filling in.</p>
            {l.problems.length > 0 && !dirty && <ul className="text-xs m-0 pl-4" style={{ color: "#F2C46B" }}>{l.problems.map(p => <li key={p}>{p}</li>)}</ul>}
            <Field label="A note in the email (optional)"><textarea className={field} style={fieldStyle} rows={2} maxLength={4000} value={message} placeholder={`Please read and sign the attached CDM appointment.`} onChange={e => setMessage(e.target.value)} /></Field>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={remove} className="mr-auto text-xs text-red-300 hover:underline bg-transparent">Delete</button>
              <button type="button" onClick={save} disabled={busy || !dirty} className="px-3 py-1.5 text-sm disabled:opacity-50" style={outline}>Save</button>
              <button type="button" onClick={() => act("send", { message })} disabled={busy} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>Send to sign</button>
            </div>
          </>
        ) : (
          <>
            <div className="rounded border p-3 text-sm whitespace-pre-wrap max-h-80 overflow-y-auto" style={{ ...card, color: "#E6EAF7" }}>{l.body}</div>
            {l.link && l.status === "sent" && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span style={muted}>Signing link for {l.partyEmail}:</span>
                <code className="break-all" style={{ color: "#C9D2F0" }}>{l.link}</code>
                <button type="button" onClick={copy} className="text-blue-300 hover:underline bg-transparent">Copy</button>
              </div>
            )}
            {l.partySignedAt && (
              <div className="rounded border p-3 flex flex-wrap items-center gap-3" style={card}>
                {l.partySignature && <img src={l.partySignature} alt={`${l.partySignedName}'s signature`} className="h-12 bg-white rounded px-1" />}
                <span className="text-sm text-white">{l.partySignedName}{l.partyPosition ? `, ${l.partyPosition}` : ""}<span className="block text-xs" style={muted}>Signed {day(l.partySignedAt)} for {l.partyName}</span></span>
              </div>
            )}
            {l.psgAt && (
              <div className="rounded border p-3 flex flex-wrap items-center gap-3" style={card}>
                {l.psgSignature && <img src={l.psgSignature} alt={`${l.psgName}'s signature`} className="h-12 bg-white rounded px-1" />}
                <span className="text-sm text-white">{l.psgName}<span className="block text-xs" style={muted}>Countersigned {day(l.psgAt)}</span></span>
              </div>
            )}
            {l.status === "party_signed" && (admin ? (
              <div className="space-y-2">
                <SignaturePad label="Countersign for us" onChange={setSig} mine />
                <div className="flex justify-end"><button type="button" onClick={() => act("countersign", { signature: sig })} disabled={busy || !sig} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>Countersign</button></div>
              </div>
            ) : <p className="text-xs m-0" style={muted}>Waiting for a director (an admin) to countersign. They&apos;ve been told.</p>)}
            {l.status !== "signed" && <div className="flex justify-end"><button type="button" onClick={() => act("take_back")} disabled={busy} className="px-3 py-1 text-xs" style={outline}>Take back to edit</button></div>}
          </>
        )}
      </div>
    </Modal>
  );
}

function Wording({ onClose }: { onClose: () => void }) {
  const [t, setT] = useState<Record<CdmKind, { body: string; custom: boolean }> | null>(null);
  const [kind, setKind] = useState<CdmKind>("pc");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback((k?: CdmKind) => fetch("/api/hs/cdm-templates").then(r => r.json()).then(j => { setT(j); if (k) setBody(j[k].body); }).catch(() => setT(null)), []);
  useEffect(() => { load("pc"); }, [load]);
  const pick = (k: CdmKind) => { setKind(k); if (t) setBody(t[k].body); };
  async function save(reset = false) {
    if (reset && !(await confirmDialog("Put the Hub's own wording back for this letter?"))) return;
    setBusy(true);
    const j = await send("/api/hs/cdm-templates", "PUT", { kind, body: reset ? "" : body });
    setBusy(false);
    if (j) load(kind);
  }
  return (
    <Modal title="CDM letter wording" onClose={onClose}>
      {!t ? <p className="text-sm" style={muted}>Loading…</p> : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1" role="tablist">
            {CDM_KINDS.map(k => <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => pick(k)} className="px-2.5 py-1 text-xs font-bold" style={kind === k ? primary : outline}>{CDM_KIND_SHORT[k]}{t[k].custom ? " ·" : ""}</button>)}
          </div>
          <p className="text-xs m-0" style={muted}>{CDM_KIND_LABEL[kind]}. {t[kind].custom ? "Your own wording." : "The Hub's own wording, drafted from CDM 2015."} New letters use this; letters already made keep theirs.</p>
          <textarea className={`${field} font-mono`} style={{ ...fieldStyle, fontSize: 12.5, lineHeight: 1.5 }} rows={18} value={body} onChange={e => setBody(e.target.value)} />
          <p className="text-xs m-0" style={muted}>Filled in for each letter: {CDM_FIELDS.map(f => <span key={f.key} className="inline-block mr-2"><code style={{ color: "#C9D2F0" }}>{`{{${f.key}}}`}</code> {f.label}</span>)}</p>
          <div className="flex flex-wrap justify-end gap-2">
            {t[kind].custom && <button type="button" onClick={() => save(true)} disabled={busy} className="mr-auto text-xs text-blue-300 hover:underline bg-transparent">Put the Hub&apos;s wording back</button>}
            <button type="button" onClick={() => save()} disabled={busy || body === t[kind].body} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>Save the wording</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function CdmLetters({ packId }: { packId: number }) {
  const [d, setD] = useState<{ letters: CdmLetterRow[]; me: { admin: boolean; editWording: boolean } } | null>(null);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [wording, setWording] = useState(false);
  const load = useCallback(() => fetch(`/api/hs/show-packs/${packId}/cdm`).then(r => (r.ok ? r.json() : null)).then(setD).catch(() => setD(null)), [packId]);
  useEffect(() => { load(); }, [load]);
  if (!d) return null;
  const open = d.letters.find(l => l.id === openId) ?? null;
  return (
    <div className="rounded-lg border p-4" style={card}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h3 className="text-sm font-bold text-white m-0 mr-auto">CDM appointments</h3>
        {d.me.editWording && <button type="button" onClick={() => setWording(true)} className="text-xs text-blue-300 hover:underline bg-transparent">Letter wording</button>}
        <button type="button" onClick={() => setAdding(true)} className="px-3 py-1 text-xs font-bold" style={outline}>+ Appointment letter</button>
      </div>
      {d.letters.length === 0 ? (
        <p className="text-sm m-0" style={muted}>Usually the producer is client, principal designer and principal contractor, with our production managers carrying out functions of the client: then no letter is needed. Add one when a contract makes us principal designer or principal contractor, or when we appoint contractors and designers.</p>
      ) : (
        <ul className="list-none m-0 p-0">
          {d.letters.map(l => (
            <li key={l.id} className="border-t first:border-t-0 py-2 flex flex-wrap items-center gap-2" style={{ borderColor: "var(--psg-card-border)" }}>
              <button type="button" onClick={() => setOpenId(l.id)} className="text-sm text-white hover:underline bg-transparent text-left mr-auto">{CDM_KIND_SHORT[l.kind]} · {l.partyName}<span className="block text-xs" style={muted}>{CDM_KIND_LABEL[l.kind]}</span></button>
              <span className="text-xs font-bold px-2 py-0.5" style={chip(l.status)}>{CDM_STATUS_LABEL[l.status] ?? l.status}</span>
            </li>
          ))}
        </ul>
      )}
      {adding && <NewLetter packId={packId} onClose={() => setAdding(false)} onDone={l => { setAdding(false); load(); setOpenId(l.id); }} />}
      {open && <LetterView key={`${open.id}-${open.status}-${open.body.length}`} l={open} admin={d.me.admin} onClose={() => setOpenId(null)} onChanged={keep => { load(); if (!keep) setOpenId(null); }} />}
      {wording && <Wording onClose={() => setWording(false)} />}
    </div>
  );
}
