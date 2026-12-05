"use client";

// Shared bits of the Tenders and bids pages: types, the input style, the bid accent, the
// countdown chip and the add / edit form.
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { PORTALS, SOURCES, countdown } from "@/lib/tendersCore";

export const BID_ACCENT = "#F2C46B"; // the brief: a bid's accent is amber

export type Person = { id: number; name: string; avatarUrl?: string | null; color?: string | null };
export type TenderCard = {
  id: number; title: string; buyer: string | null; source: string; portal: string | null; value: number | null; framework: boolean;
  closesAt: string | null; stage: string; decision: string | null; outcome: string | null; resultAt: string | null; leadId: number | null;
  lead: Person | null; members: { user: Person }[];
};
export type FeedMatch = {
  id: number; source: string; title: string; buyer: string | null; description: string | null; value: number | null; closesAt: string | null;
  noticeUrl: string | null; cpv: string | null; matchedOn: string | null; publishedAt: string | null;
};
export type FeedState = {
  matches: FeedMatch[];
  status: Record<string, { lastGood: string | null; lastTried: string; ok: boolean; found: number; added: number; error?: string }>;
  settings: { cpv: string[]; keywords: string[] };
  running: boolean;
};
export type BoardData = { tenders: TenderCard[]; outOfDate: number | null; full: boolean; me: number; staff: { id: number; name: string }[]; feeds: FeedState | null };

export const inp: React.CSSProperties = {
  minHeight: 40, width: "100%", padding: "8px 10px", background: "var(--nl-bg)", color: "var(--nl-text)",
  border: "1px solid var(--nl-border)", font: "500 14px var(--nl-font, inherit)",
};

export function Countdown({ closesAt }: { closesAt: string | null }) {
  const c = countdown(closesAt);
  if (!c) return null;
  return <span className={`nl-chip${c.tone ? ` nl-chip-${c.tone}` : ""}`} style={c.tone === "bad" ? { background: "#3a1414", borderColor: "#a04040" } : c.tone === "good" ? { background: "#10301f", borderColor: "#2f7a52" } : undefined}>{c.text}</span>;
}

export function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 min-w-0${wide ? " sm:col-span-2" : ""}`}>
      <span className="nl-caps">{label}</span>
      {children}
    </label>
  );
}

/** A stored instant as the value for a datetime-local box, in UK time. */
export function toLocalInput(iso: string | null, withTime = true): string {
  if (!iso) return "";
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
  if (!withTime) return day;
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${day}T${t}`;
}

export type TenderFormValues = {
  title: string; buyer: string; source: string; noticeUrl: string; portal: string; portalRef: string; value: string; framework: boolean;
  closesAt: string; clarifyBy: string; contractStart: string; contractEnd: string; cpv: string; venue: string; awardCriteria: string; summary: string;
  leadId: string; memberIds: number[];
};
export const BLANK_TENDER: TenderFormValues = {
  title: "", buyer: "", source: "manual", noticeUrl: "", portal: "", portalRef: "", value: "", framework: false,
  closesAt: "", clarifyBy: "", contractStart: "", contractEnd: "", cpv: "", venue: "", awardCriteria: "", summary: "", leadId: "", memberIds: [],
};

/** Add a tender by hand, or edit one. `full` shows the lead and team pickers. */
export function TenderForm({ title, initial, staff, full, creating = false, onClose, onSave }: {
  title: string; creating?: boolean; initial: TenderFormValues; staff: { id: number; name: string }[]; full: boolean;
  onClose: () => void; onSave: (v: TenderFormValues) => Promise<string | null>;
}) {
  const [f, setF] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof TenderFormValues>(k: K, v: TenderFormValues[K]) => setF(p => ({ ...p, [k]: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.title.trim()) return setErr("Give the tender a title");
    setSaving(true);
    try {
      const problem = await onSave(f);
      if (problem) setErr(problem);
    } catch {
      setErr("Couldn't reach the Hub. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Title" wide><input style={inp} value={f.title} onChange={e => set("title", e.target.value)} placeholder="e.g. Cambridge Folk Festival – power, lighting and sound" autoFocus /></Field>
        <Field label="Buyer"><input style={inp} value={f.buyer} onChange={e => set("buyer", e.target.value)} placeholder="e.g. Cambridge City Council" /></Field>
        <Field label="Found on">
          <select style={inp} value={f.source} onChange={e => set("source", e.target.value)}>{SOURCES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
        </Field>
        <Field label="Portal">
          <input style={inp} list="tender-portals" value={f.portal} onChange={e => set("portal", e.target.value)} placeholder="In-tend, The Chest, Atamis…" />
          <datalist id="tender-portals">{PORTALS.map(p => <option key={p} value={p} />)}</datalist>
        </Field>
        <Field label="Portal reference"><input style={inp} value={f.portalRef} onChange={e => set("portalRef", e.target.value)} /></Field>
        <Field label="Notice link" wide><input style={inp} type="url" value={f.noticeUrl} onChange={e => set("noticeUrl", e.target.value)} placeholder="https://www.find-tender.service.gov.uk/…" /></Field>
        <Field label="Value (£, ex VAT)"><input style={inp} inputMode="decimal" value={f.value} onChange={e => set("value", e.target.value)} placeholder="e.g. 90000" /></Field>
        <label className="flex items-center gap-2 self-end" style={{ minHeight: 40 }}>
          <input type="checkbox" checked={f.framework} onChange={e => set("framework", e.target.checked)} />
          <span className="text-sm">A framework (left out of value in play)</span>
        </label>
        <Field label="Closes (UK time)"><input style={inp} type="datetime-local" value={f.closesAt} onChange={e => set("closesAt", e.target.value)} /></Field>
        <Field label="Clarification deadline"><input style={inp} type="datetime-local" value={f.clarifyBy} onChange={e => set("clarifyBy", e.target.value)} /></Field>
        <Field label="Contract starts"><input style={inp} type="date" value={f.contractStart} onChange={e => set("contractStart", e.target.value)} /></Field>
        <Field label="Contract ends"><input style={inp} type="date" value={f.contractEnd} onChange={e => set("contractEnd", e.target.value)} /></Field>
        <Field label="Venue"><input style={inp} value={f.venue} onChange={e => set("venue", e.target.value)} /></Field>
        <Field label="CPV codes"><input style={inp} value={f.cpv} onChange={e => set("cpv", e.target.value)} placeholder="79952000, 79952100" /></Field>
        <Field label="Award criteria" wide><input style={inp} value={f.awardCriteria} onChange={e => set("awardCriteria", e.target.value)} placeholder="e.g. Quality 60% · Price 40%" /></Field>
        <Field label="What the buyer wants" wide><textarea style={{ ...inp, minHeight: 90 }} value={f.summary} onChange={e => set("summary", e.target.value)} /></Field>
        {full && (
          <>
            <Field label="Bid lead">
              <select style={inp} value={f.leadId} onChange={e => set("leadId", e.target.value)}>
                <option value="">{creating ? "Me" : "No one"}</option>
                {staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <fieldset className="flex flex-col gap-1 min-w-0">
              <legend className="nl-caps mb-1">Bid team</legend>
              <div className="flex flex-col gap-1 overflow-y-auto" style={{ maxHeight: 120, border: "1px solid var(--nl-border)", padding: 8 }}>
                {staff.map(s => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={f.memberIds.includes(s.id)} onChange={e => set("memberIds", e.target.checked ? [...f.memberIds, s.id] : f.memberIds.filter(x => x !== s.id))} />
                    {s.name}
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {err && <p role="alert" className="text-sm sm:col-span-2" style={{ color: "var(--nl-bad)" }}>{err}</p>}
        <div className="flex gap-2 justify-end sm:col-span-2">
          <button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="nl-btn nl-btn-primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Form values → the API's fields. */
export function formBody(f: TenderFormValues, full: boolean, creating: boolean) {
  const { memberIds, leadId, ...rest } = f;
  return { ...rest, ...(full ? { memberIds, leadId: leadId || (creating ? undefined : null) } : {}) };
}
