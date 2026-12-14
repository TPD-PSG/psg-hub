"use client";
// Production riders, stage 1 (14 Dec 2026): the show's technical rider, laid out like PSG's own. Start from
// PSG's standard template or a copy of another show's, then edit the sections, tables and wording.
import { useCallback, useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import {
  CREW_DEPTS, CREW_PHASES, PHASE_LABEL, REPLY_LABEL, callsByPhase, fillHaulage, isSubHeading, mergeRead, newId, resolveContacts, riderForVenue, startsPage,
  type CompanyLine, type ContactOption, type CrewCall, type HaulageInfo, type PowerLine, type RiderContact, type RiderContactPick,
  PICTURE_LIMITS, type RiderData, type RiderPictureInfo, type RiderSection, type RunningLine,
} from "@/lib/riderCore";
import { inp, inpStyle, sendJson, type TabProps } from "../shared";
import TourNeeds from "./TourNeeds";
import { RESULT_TEXT, type ReadSuggestion, type Result } from "@/lib/fitCheckCore";
import type { StopCheck } from "@/lib/riderCheckCore";

type Rider = RiderData & {
  id: number; version: number; nextVersion: number; sentAt: string | null; changedAt: string | null; updatedAt: string;
  // Stage 2: filled in from the Hub
  contactPicks: RiderContactPick[]; contacts: RiderContact[]; needs: Record<string, unknown> | null;
  contactOptions?: ContactOption[]; haulage?: HaulageInfo[];
  pictures: RiderPictureInfo[];
};
type CopyOption = { productionId: number; name: string; archived: boolean; version: number };

const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const card = { ...border, backgroundColor: "var(--psg-card-bg)" };
const btn = "text-xs px-3 py-1.5 rounded border hover:bg-white/5";
const fmt = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function RiderTab({ prod }: TabProps) {
  const [rider, setRider] = useState<Rider | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Rider | null>(null);
  const [saving, setSaving] = useState(false);
  const [copyList, setCopyList] = useState<CopyOption[] | null>(null);
  const [copyFrom, setCopyFrom] = useState("");
  // Sections start folded to their headings to save space; open the ones you're working on
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpenIds(o => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const load = useCallback(async () => {
    const r = await fetch(`/api/productions/${prod.id}/rider`);
    const j = await r.json().catch(() => ({}));
    if (r.ok) { setRider(j.rider); setCanEdit(!!j.canEdit); } else setError(j.error ?? "Couldn't load the rider");
    setLoaded(true);
  }, [prod.id]);
  useEffect(() => { void load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect -- loads the rider once the tab shows

  useEffect(() => {
    if (!canEdit || rider || !loaded) return;
    fetch(`/api/productions/${prod.id}/rider?copyList=1`).then(r => (r.ok ? r.json() : [])).then(setCopyList).catch(() => setCopyList([]));
  }, [canEdit, rider, loaded, prod.id]);

  async function start(from: string | number): Promise<Rider | null> {
    setError(""); setSaving(true);
    const r = await sendJson(`/api/productions/${prod.id}/rider`, "POST", { from });
    setSaving(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "Couldn't start the rider"); return null; }
    setRider(j.rider); setDraft(structuredClone(j.rider));
    return j.rider;
  }

  // Stage 6: AI reads an existing rider into the form (nothing saved until Save)
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState("");
  const [readNeeds, setReadNeeds] = useState<ReadSuggestion[]>([]);
  async function readFile(file: File) {
    setError(""); setReadNote(""); setReadNeeds([]);
    const base = draft ?? (rider ? structuredClone(rider) : await start("template"));
    if (!base) return;
    setReading(true);
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch(`/api/productions/${prod.id}/rider/read`, { method: "POST", body: fd }).catch(() => null);
    setReading(false);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { setError(j.error ?? "Couldn't read that file"); setDraft(base); return; }
    const { rider: merged, filled } = mergeRead(base, j.read);
    setDraft({ ...base, ...merged });
    setReadNeeds(j.needs ?? []);
    setReadNote(filled
      ? `Filled ${filled} ${filled === 1 ? "part" : "parts"} of the rider from ${j.file}. Check each section against the file, then Save rider. Nothing is saved yet.`
      : `Nothing could be read from ${j.file}. Type the rider in, or try the PDF.`);
  }
  async function putNeeds() {
    const cur = await fetch(`/api/productions/${prod.id}/fit-needs`).then(r => r.json()).catch(() => null);
    const body: Record<string, unknown> = { ...(cur?.needs ?? {}) };
    delete body.updatedAt;
    for (const n of readNeeds) body[n.key] = n.value;
    const r = await sendJson(`/api/productions/${prod.id}/fit-needs`, "PUT", body);
    if (!r.ok) { setError((await r.json().catch(() => ({}))).error ?? "Couldn't save the sizes"); return; }
    setReadNeeds([]); setReadNote(n => `${n} The sizes are in Tour needs.`);
    void load();
  }
  const readButton = (text: string) => (
    <label className="text-xs inline-flex items-center gap-2 cursor-pointer" style={muted}>
      <span className={btn} style={{ ...border, color: "var(--psg-muted)" }}>{reading ? "Reading…" : text}</span>
      <input type="file" className="sr-only" disabled={reading} accept=".pdf,.docx,.txt,application/pdf"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void readFile(f); }} />
    </label>
  );
  const readPanel = (readNote || readNeeds.length > 0) && (
    <div className="rounded border p-3 space-y-2 text-xs" style={border} role="status">
      {readNote && <p className="text-amber-200">{readNote}</p>}
      {readNeeds.length > 0 && (
        <div className="space-y-1" style={muted}>
          <p>It also found {readNeeds.length} {readNeeds.length === 1 ? "size" : "sizes"} for Tour needs (the fit check):</p>
          <ul className="list-disc pl-5">{readNeeds.map(n => <li key={n.key}>{n.label}: “{n.quote}”</li>)}</ul>
          <button type="button" onClick={putNeeds} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>Put these in Tour needs</button>
        </div>
      )}
    </div>
  );

  async function save() {
    if (!draft) return;
    setError(""); setSaving(true);
    const r = await sendJson(`/api/productions/${prod.id}/rider`, "PUT", draft);
    setSaving(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "Couldn't save"); return; }
    setRider(j.rider); setDraft(null);
  }

  const [pdfBusy, setPdfBusy] = useState(false);
  async function downloadPdf() {
    if (!rider) return;
    setPdfBusy(true); setError("");
    try {
      const { exportRiderPdf } = await import("@/lib/riderPdf");
      await exportRiderPdf({ productionName: prod.name, logoUrl: prod.logoUrl, rider, version: rider.nextVersion, contacts: rider.contacts, needs: rider.needs, pictures: rider.pictures });
    } catch { setError("Couldn't make the PDF. Try again."); }
    setPdfBusy(false);
  }

  if (!loaded) return <p className="text-sm py-8 text-center" style={muted}>Loading…</p>;

  if (!rider) {
    return (
      <div className="rounded-lg border p-6 space-y-4" style={card}>
        <div>
          <h2 className="text-base font-semibold text-white">Technical rider</h2>
          <p className="text-sm mt-1" style={muted}>{canEdit ? "This show has no rider yet. Start from PSG's standard rider, or copy another show's and change what's different." : "This show has no rider yet."}</p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-end gap-3">
            <button type="button" disabled={saving} onClick={() => start("template")} className="text-sm px-4 py-2 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Start from PSG&apos;s template</button>
            <span className="text-xs" style={muted}>or</span>
            <label className="text-xs" style={muted}>
              Copy another show&apos;s rider
              <select className={`${inp} mt-1`} style={inpStyle} value={copyFrom} onChange={e => setCopyFrom(e.target.value)} disabled={!copyList?.length}>
                <option value="">{copyList === null ? "Loading…" : copyList.length ? "Pick a show" : "No other riders yet"}</option>
                {copyList?.map(c => <option key={c.productionId} value={c.productionId}>{c.name}{c.archived ? " (archived)" : ""} · V{c.version}</option>)}
              </select>
            </label>
            <button type="button" disabled={saving || !copyFrom} onClick={() => start(Number(copyFrom))} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>Copy</button>
            <span className="text-xs" style={muted}>or</span>
            {readButton("Read an existing rider")}
          </div>
        )}
        {canEdit && <p className="text-xs" style={muted}>Reading a rider: upload the show&apos;s rider as a PDF or Word file and AI fills in PSG&apos;s template from it, in the file&apos;s own words, for you to check and save.</p>}
        {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
      </div>
    );
  }

  const shown = draft ?? rider;
  const editing = !!draft;
  const set = (patch: Partial<Rider>) => setDraft(d => (d ? { ...d, ...patch } : d));
  const setSection = (id: string, patch: Partial<RiderSection>) => set({ sections: shown.sections.map(s => (s.id === id ? { ...s, ...patch } : s)) });
  const move = (i: number, by: number) => {
    const list = [...shown.sections];
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set({ sections: list });
  };
  async function removeSection(s: RiderSection) {
    if (!await confirmDialog(`Remove the "${s.title}" section from this rider? Its wording${shown.pictures?.some(p => p.sectionId === s.id) ? " and pictures go" : " goes"} when you save.`)) return;
    set({ sections: shown.sections.filter(x => x.id !== s.id) });
  }

  const versionText = rider.sentAt
    ? `V${rider.version} sent ${fmt(rider.sentAt)}${rider.nextVersion > rider.version ? ` · changed since, goes out as V${rider.nextVersion}` : ""}`
    : `V${rider.version} · not sent yet`;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4 flex flex-wrap items-start justify-between gap-3" style={card}>
        <div className="min-w-0 space-y-2">
          {editing ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs" style={muted}>Title<input className={`${inp} mt-1`} style={inpStyle} maxLength={120} value={shown.title} onChange={e => set({ title: e.target.value })} /></label>
              <label className="text-xs" style={muted}>Tour (under the title)<input className={`${inp} mt-1`} style={inpStyle} maxLength={120} placeholder="UK TOUR 2026/2027" value={shown.tourLabel} onChange={e => set({ tourLabel: e.target.value })} /></label>
            </div>
          ) : (
            <div>
              <h2 className="text-base font-semibold text-white">{shown.title}{shown.tourLabel ? <span className="font-normal" style={muted}> · {shown.tourLabel}</span> : null}</h2>
            </div>
          )}
          <p className="text-xs" style={muted}>{versionText} · last changed {fmt(rider.updatedAt)}</p>
          {editing && (
            <label className="text-xs inline-flex items-center gap-2" style={muted}>
              <input type="checkbox" checked={shown.notesPage} onChange={e => set({ notesPage: e.target.checked })} /> Blank notes page at the end
            </label>
          )}
        </div>
        {(
          <div className="flex gap-2 shrink-0">
            {!editing && <button type="button" disabled={pdfBusy} onClick={downloadPdf} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>{pdfBusy ? "Making PDF…" : "Download PDF"}</button>}
            {!canEdit ? null : editing ? (
              <>
                <button type="button" disabled={saving} onClick={save} className="text-xs px-3 py-1.5 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : "Save rider"}</button>
                <button type="button" onClick={() => { setDraft(null); setError(""); }} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>Cancel</button>
              </>
            ) : (
              <button type="button" onClick={() => setDraft(structuredClone(rider))} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>Edit rider</button>
            )}
          </div>
        )}
      </div>
      {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
      {editing && <div className="flex flex-wrap items-center gap-2">{readButton("Fill from a rider file")}<span className="text-xs" style={muted}>AI puts the file&apos;s wording into the sections below, for you to check before saving.</span></div>}
      {readPanel}

      {!editing && <VenuePanel prodId={prod.id} prodName={prod.name} logoUrl={prod.logoUrl} rider={rider} canEdit={canEdit} />}
      {!editing && <CheckPanel prodId={prod.id} updatedAt={rider.updatedAt} />}

      {(() => {
        const ids = shown.sections.filter(s => editing || !s.hidden).map(s => s.id);
        const allOpen = ids.length > 0 && ids.every(id => openIds.has(id));
        return ids.length > 1 && (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpenIds(allOpen ? new Set() : new Set(ids))} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>{allOpen ? "Close all sections" : "Open all sections"}</button>
          </div>
        );
      })()}

      {shown.sections.map((s, i) => {
        if (!editing && s.hidden) return null;
        const isOpen = openIds.has(s.id);
        return (
          <section key={s.id} className={`rounded-lg border ${isOpen ? "p-4 space-y-3" : "px-4 py-2.5"}`} style={{ ...card, opacity: s.hidden ? 0.6 : 1 }} aria-label={s.title}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button type="button" onClick={() => toggle(s.id)} aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : "Open"} ${s.title}`}
                  className="px-1 text-xs shrink-0 hover:text-white" style={muted}>{isOpen ? "▾" : "▸"}</button>
                {editing
                  ? <input className={`${inp} max-w-md font-semibold`} style={inpStyle} maxLength={120} value={s.title} aria-label="Section heading" onChange={e => setSection(s.id, { title: e.target.value })} />
                  : <button type="button" onClick={() => toggle(s.id)} className="text-left text-sm font-semibold uppercase tracking-wide text-white truncate"><h3 className="inline">{s.title}</h3></button>}
                {(() => { const n = rider.pictures.filter(p => p.sectionId === s.id).length; return n ? <span className="text-xs shrink-0" style={muted}>{n} {n === 1 ? "picture" : "pictures"}</span> : null; })()}
              </div>
              {editing && (
                <div className="flex items-center gap-1 text-xs" style={muted}>
                  <label className="inline-flex items-center gap-1 mr-2"><input type="checkbox" checked={!s.hidden} onChange={e => setSection(s.id, { hidden: !e.target.checked })} /> On the rider</label>
                  <label className="inline-flex items-center gap-1 mr-2" title="In the PDF, this section starts at the top of a fresh page"><input type="checkbox" checked={startsPage(s)} onChange={e => setSection(s.id, { newPage: e.target.checked })} /> New page</label>
                  <button type="button" className="px-2 py-1 hover:text-white" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
                  <button type="button" className="px-2 py-1 hover:text-white" aria-label="Move down" disabled={i === shown.sections.length - 1} onClick={() => move(i, 1)}>▼</button>
                  {s.kind === "text" && <button type="button" className="px-2 py-1 text-red-400" onClick={() => removeSection(s)}>Remove</button>}
                </div>
              )}
            </div>
            {isOpen && <SectionBody section={s} rider={shown} editing={editing} set={set} setSection={patch => setSection(s.id, patch)} prodId={prod.id} onNeedsSaved={load} />}
            {isOpen && (editing || rider.pictures.some(p => p.sectionId === s.id)) && (
              <Pictures prodId={prod.id} sectionId={s.id} editing={editing} pictures={rider.pictures.filter(p => p.sectionId === s.id)}
                onChange={pictures => setRider(r => (r ? { ...r, pictures } : r))} all={rider.pictures} />
            )}
          </section>
        );
      })}

      {editing && (
        <button type="button" onClick={() => { const id = newId(); set({ sections: [...shown.sections, { id, kind: "text", key: null, title: "New section", body: "", hidden: false }] }); setOpenIds(o => new Set(o).add(id)); }}
          className={btn} style={{ ...border, color: "var(--psg-muted)" }}>+ Add a section</button>
      )}
    </div>
  );
}

/** Text as it prints: short capital lines and lines ending ":" stand out as sub-headings. */
function Wording({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <div className="text-sm space-y-1">
      {text.split("\n").map((line, i) => (line.trim()
        ? <p key={i} className={isSubHeading(line) ? "font-semibold text-white" : "text-white/90"}>{line}</p>
        : <div key={i} className="h-2" />))}
    </div>
  );
}

function TextBox({ value, onChange, rows = 6, label = "Wording" }: { value: string; onChange: (v: string) => void; rows?: number; label?: string }) {
  return (
    <label className="block text-xs" style={muted}>
      {label}
      <textarea className={`${inp} mt-1 font-mono text-xs`} style={inpStyle} rows={rows} maxLength={20000} value={value} onChange={e => onChange(e.target.value)} />
      <span className="block mt-1">A short line in CAPITALS, or one ending with a colon, prints as a sub-heading.</span>
    </label>
  );
}

function SectionBody({ section: s, rider, editing, set, setSection, prodId, onNeedsSaved }: {
  section: RiderSection; rider: Rider; editing: boolean; set: (p: Partial<Rider>) => void; setSection: (p: Partial<RiderSection>) => void;
  prodId: number; onNeedsSaved: () => void;
}) {
  const bodyBox = editing ? <TextBox value={s.body} onChange={v => setSection({ body: v })} rows={s.kind === "text" ? 8 : 3} label={s.kind === "text" ? "Wording" : "Wording under the table (optional)"} /> : <Wording text={s.body} />;
  if (s.kind === "company") return <>{editing ? <CompanyEditor rows={rider.company} onChange={company => set({ company })} /> : <CompanyView rows={rider.company} />}{bodyBox}</>;
  if (s.kind === "running") return <>{editing ? <RunningEditor rows={rider.running} onChange={running => set({ running })} /> : <RunningView rows={rider.running} />}{bodyBox}</>;
  if (s.kind === "crew") return <>{editing ? <CrewEditor calls={rider.crewCalls} onChange={crewCalls => set({ crewCalls })} /> : <CrewView calls={rider.crewCalls} />}{bodyBox}</>;
  if (s.kind === "power") return <>{editing ? <PowerEditor rows={rider.power} onChange={power => set({ power })} /> : <PowerView rows={rider.power} />}{bodyBox}</>;
  if (s.kind === "contacts") return <>{editing ? <ContactPicker rider={rider} onChange={contactPicks => set({ contactPicks })} /> : <ContactsView rows={rider.contacts} />}{bodyBox}</>;
  if (s.kind === "needs") return <><p className="text-xs" style={muted}>The sizes from Tour needs, the same ones the fit check uses. Change them here or on Tour stops.</p><TourNeeds prodId={prodId} onSaved={onNeedsSaved} />{bodyBox}</>;
  if (s.key === "haulage" && editing) {
    const moves = rider.haulage ?? [];
    return (
      <>
        <div className="flex flex-wrap items-center gap-2 text-xs" style={muted}>
          <button type="button" disabled={!moves.length} className={btn} style={{ ...border, color: "var(--psg-muted)" }} onClick={() => setSection({ body: fillHaulage(s.body, moves) })}>Fill from Haulage</button>
          <span>{moves.length ? `Puts in the haulier and trucks from the show's ${moves.length} haulage ${moves.length === 1 ? "movement" : "movements"}.` : "No haulage on this show yet."}</span>
        </div>
        {bodyBox}
      </>
    );
  }
  return bodyBox;
}

// ── Tables ──

function ContactsView({ rows }: { rows: RiderContact[] }) {
  if (!rows.length) return empty("contacts on the list");
  return (
    <div className="overflow-x-auto">
      <table className="text-sm text-white w-full">
        <thead><tr className="text-xs text-left" style={muted}><th className={`${cell} pl-0`}>Role</th><th className={cell}>Name</th><th className={cell}>Email</th><th className={cell}>Phone</th></tr></thead>
        <tbody>{rows.map(c => <tr key={c.key}><td className={`${cell} pl-0`}>{c.printRole}</td><td className={cell}>{c.name}</td><td className={cell}>{c.email}</td><td className={cell}>{c.phone}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function ContactPicker({ rider, onChange }: { rider: Rider; onChange: (p: RiderContactPick[]) => void }) {
  const options = rider.contactOptions ?? [];
  const picks = rider.contactPicks;
  const picked = new Set(picks.map(p => p.key));
  const resolved = resolveContacts(picks, options);
  const move = (i: number, by: number) => {
    const list = [...picks]; const j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]]; onChange(list);
  };
  if (!options.length) return <p className="text-xs" style={muted}>Add people on the show&apos;s Contacts or PSG team first, then tick who goes on the rider.</p>;
  return (
    <div className="space-y-3">
      {resolved.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs" style={muted}>On the rider, in this order. Change a role to print it differently.</p>
          {resolved.map((c, i) => (
            <div key={c.key} className="flex items-center gap-2">
              <input className={`${inp} w-48`} style={inpStyle} aria-label={`Role for ${c.name}`} maxLength={200} placeholder={c.printRole}
                value={picks[i].role} onChange={e => onChange(picks.map((p, j) => (j === i ? { ...p, role: e.target.value } : p)))} />
              <span className="text-sm text-white flex-1 min-w-0 truncate">{c.name}<span style={muted}>{c.email ? ` · ${c.email}` : ""}</span></span>
              <button type="button" className="text-xs px-2" style={muted} aria-label="Move up" onClick={() => move(i, -1)}>▲</button>
              <button type="button" className="text-xs px-2" style={muted} aria-label="Move down" onClick={() => move(i, 1)}>▼</button>
            </div>
          ))}
        </div>
      )}
      <details className="text-xs" style={muted} open={!resolved.length}>
        <summary className="cursor-pointer">Tick who goes on the rider ({picks.length} of {options.length})</summary>
        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1">
          {options.map(o => (
            <label key={o.key} className="inline-flex items-center gap-2">
              <input type="checkbox" checked={picked.has(o.key)}
                onChange={e => onChange(e.target.checked ? [...picks, { key: o.key, role: "" }] : picks.filter(p => p.key !== o.key))} />
              <span className="text-white">{o.name}</span><span>{[o.role, o.group === "PSG team" ? "PSG team" : o.company].filter(Boolean).join(" · ")}</span>
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}

const cell = "px-2 py-1";
const empty = (what: string) => <p className="text-xs" style={muted}>No {what} yet.</p>;

function CompanyView({ rows }: { rows: CompanyLine[] }) {
  if (!rows.length) return empty("touring company");
  return <ul className="text-sm text-white space-y-0.5">{rows.map(r => <li key={r.id}>{r.count != null ? `${r.count} x ` : ""}{r.role}</li>)}</ul>;
}
function CompanyEditor({ rows, onChange }: { rows: CompanyLine[]; onChange: (r: CompanyLine[]) => void }) {
  const upd = (id: string, p: Partial<CompanyLine>) => onChange(rows.map(r => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="space-y-2">
      {rows.map(r => (
        <div key={r.id} className="flex gap-2 items-center">
          <input className={`${inp} w-20`} style={inpStyle} inputMode="numeric" aria-label="How many" value={r.count ?? ""} onChange={e => upd(r.id, { count: e.target.value === "" ? null : Number(e.target.value.replace(/\D/g, "")) })} />
          <span className="text-xs" style={muted}>x</span>
          <input className={inp} style={inpStyle} aria-label="Role" maxLength={200} value={r.role} onChange={e => upd(r.id, { role: e.target.value })} />
          <button type="button" className="text-xs text-red-400 px-2" aria-label="Remove" onClick={() => onChange(rows.filter(x => x.id !== r.id))}>✕</button>
        </div>
      ))}
      <button type="button" className={btn} style={{ ...border, color: "var(--psg-muted)" }} onClick={() => onChange([...rows, { id: newId("c"), count: 1, role: "" }])}>+ Add a role</button>
    </div>
  );
}

function RunningView({ rows }: { rows: RunningLine[] }) {
  if (!rows.length) return empty("running times");
  return <table className="text-sm text-white"><tbody>{rows.map(r => <tr key={r.id}><td className={`${cell} pl-0`}>{r.label}</td><td className={cell}>{r.text}</td></tr>)}</tbody></table>;
}
function RunningEditor({ rows, onChange }: { rows: RunningLine[]; onChange: (r: RunningLine[]) => void }) {
  const upd = (id: string, p: Partial<RunningLine>) => onChange(rows.map(r => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="space-y-2">
      {rows.map(r => (
        <div key={r.id} className="flex gap-2 items-center">
          <input className={inp} style={inpStyle} placeholder="Act One" aria-label="Part" maxLength={200} value={r.label} onChange={e => upd(r.id, { label: e.target.value })} />
          <input className={inp} style={inpStyle} placeholder="65 minutes" aria-label="Length" maxLength={200} value={r.text} onChange={e => upd(r.id, { text: e.target.value })} />
          <button type="button" className="text-xs text-red-400 px-2" aria-label="Remove" onClick={() => onChange(rows.filter(x => x.id !== r.id))}>✕</button>
        </div>
      ))}
      <button type="button" className={btn} style={{ ...border, color: "var(--psg-muted)" }} onClick={() => onChange([...rows, { id: newId("t"), label: "", text: "" }])}>+ Add a line</button>
    </div>
  );
}

function PowerView({ rows }: { rows: PowerLine[] }) {
  if (!rows.length) return empty("power");
  return <table className="text-sm text-white"><tbody>{rows.map(r => <tr key={r.id}><td className={`${cell} pl-0 font-medium`}>{r.dept}</td><td className={cell}>{r.supply || <span style={muted}>not set</span>}</td></tr>)}</tbody></table>;
}
function PowerEditor({ rows, onChange }: { rows: PowerLine[]; onChange: (r: PowerLine[]) => void }) {
  const upd = (id: string, p: Partial<PowerLine>) => onChange(rows.map(r => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="space-y-2">
      {rows.map(r => (
        <div key={r.id} className="flex gap-2 items-center">
          <input className={`${inp} w-40`} style={inpStyle} placeholder="Lighting" aria-label="Department" maxLength={200} value={r.dept} onChange={e => upd(r.id, { dept: e.target.value })} />
          <input className={inp} style={inpStyle} placeholder="200A power lock" aria-label="Supply" maxLength={200} value={r.supply} onChange={e => upd(r.id, { supply: e.target.value })} />
          <button type="button" className="text-xs text-red-400 px-2" aria-label="Remove" onClick={() => onChange(rows.filter(x => x.id !== r.id))}>✕</button>
        </div>
      ))}
      <button type="button" className={btn} style={{ ...border, color: "var(--psg-muted)" }} onClick={() => onChange([...rows, { id: newId("p"), dept: "", supply: "" }])}>+ Add a supply</button>
    </div>
  );
}

function CrewView({ calls }: { calls: CrewCall[] }) {
  if (!calls.length) return empty("crew calls");
  return (
    <div className="space-y-3">
      {callsByPhase(calls).map(g => (
        <div key={g.phase}>
          <p className="text-xs font-semibold uppercase tracking-widest" style={muted}>{g.label}</p>
          {g.calls.map(c => (
            <div key={c.id} className="mt-1 text-sm text-white">
              {c.when && <p className="font-medium">{c.when}</p>}
              <p>{c.lines.map(l => `${l.count} ${l.dept}`).join(" · ") || <span style={muted}>No numbers</span>}</p>
              {c.note && <p className="text-xs mt-0.5" style={muted}>{c.note}</p>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
function CrewEditor({ calls, onChange }: { calls: CrewCall[]; onChange: (c: CrewCall[]) => void }) {
  const upd = (id: string, p: Partial<CrewCall>) => onChange(calls.map(c => (c.id === id ? { ...c, ...p } : c)));
  return (
    <div className="space-y-3">
      <datalist id="rider-crew-depts">{CREW_DEPTS.map(d => <option key={d} value={d} />)}</datalist>
      {calls.map(c => (
        <div key={c.id} className="rounded border p-3 space-y-2" style={border}>
          <div className="flex flex-wrap gap-2 items-end">
            <label className="text-xs" style={muted}>Call
              <select className={`${inp} mt-1`} style={inpStyle} value={c.phase} onChange={e => upd(c.id, { phase: e.target.value as CrewCall["phase"] })}>
                {CREW_PHASES.map(p => <option key={p} value={p}>{PHASE_LABEL[p]}</option>)}
              </select>
            </label>
            <label className="text-xs flex-1 min-w-48" style={muted}>Day and times
              <input className={`${inp} mt-1`} style={inpStyle} placeholder="MONDAY 14:00 – 21:00" maxLength={200} value={c.when} onChange={e => upd(c.id, { when: e.target.value })} />
            </label>
            <button type="button" className="text-xs text-red-400 px-2 py-2" onClick={() => onChange(calls.filter(x => x.id !== c.id))}>Remove call</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {c.lines.map((l, i) => (
              <span key={i} className="inline-flex items-center gap-1">
                <input className={`${inp} w-16`} style={inpStyle} inputMode="numeric" aria-label="How many" value={l.count || ""}
                  onChange={e => upd(c.id, { lines: c.lines.map((x, j) => (j === i ? { ...x, count: Number(e.target.value.replace(/\D/g, "")) || 0 } : x)) })} />
                <input className={`${inp} w-32`} style={inpStyle} list="rider-crew-depts" aria-label="Department" maxLength={60} value={l.dept}
                  onChange={e => upd(c.id, { lines: c.lines.map((x, j) => (j === i ? { ...x, dept: e.target.value } : x)) })} />
                <button type="button" className="text-xs text-red-400 px-1" aria-label="Remove department" onClick={() => upd(c.id, { lines: c.lines.filter((_, j) => j !== i) })}>✕</button>
              </span>
            ))}
            <button type="button" className={btn} style={{ ...border, color: "var(--psg-muted)" }} onClick={() => upd(c.id, { lines: [...c.lines, { dept: "", count: 1 }] })}>+ Department</button>
          </div>
          <input className={inp} style={inpStyle} placeholder="Note under this call (optional)" maxLength={2000} value={c.note} onChange={e => upd(c.id, { note: e.target.value })} />
        </div>
      ))}
      <button type="button" className={btn} style={{ ...border, color: "var(--psg-muted)" }} onClick={() => onChange([...calls, { id: newId("k"), phase: "load_in", when: "", lines: [{ dept: "Stage", count: 1 }], note: "" }])}>+ Add a call</button>
    </div>
  );
}

// ── Stage 3: each venue's own version ──

type VenueRow = {
  tourStopId: number | null; stopNumber: number | null; venueId: number | null; venueName: string; city: string | null;
  startDate: string | null; advancingStatus: string; notes: Record<string, string>; crewCalls: CrewCall[] | null; updatedAt: string | null;
  sentAt: string | null; sentVersion: number | null; viewedAt: string | null; link?: string | null;
  replies: Record<string, VenueReply>; unread: number; problems: number;
};
type VenueReply = { id: number; sectionId: string; status: "ok" | "problem" | "note"; text: string | null; name: string; version: number; seenAt: string | null; createdAt: string };
const REPLY_STYLE: Record<VenueReply["status"], string> = { ok: "text-green-300", problem: "text-red-300", note: "text-sky-300" };
const venueKey = (v: VenueRow) => String(v.tourStopId ?? "show");

function VenuePanel({ prodId, prodName, logoUrl, rider, canEdit }: { prodId: number; prodName: string; logoUrl: string | null; rider: Rider; canEdit: boolean }) {
  const [venues, setVenues] = useState<VenueRow[] | null>(null);
  const [pick, setPick] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [calls, setCalls] = useState<CrewCall[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/productions/${prodId}/rider/venues`);
    if (r.ok) setVenues(await r.json());
  }, [prodId]);
  useEffect(() => { void load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect -- loads the venues once the rider shows

  if (!venues) return null;
  if (!venues.length) return <p className="text-xs" style={muted}>Add tour stops to give each venue its own notes and crew calls.</p>;
  const v = venues.find(x => venueKey(x) === pick) ?? null;
  const changes = (x: VenueRow) => Object.keys(x.notes).length + (x.crewCalls ? 1 : 0);
  const sections = rider.sections.filter(s => !s.hidden);

  function open(key: string) {
    setPick(key); setEditing(false); setError("");
    const x = venues!.find(y => venueKey(y) === key);
    setNotes(x?.notes ?? {}); setCalls(x?.crewCalls ?? null);
  }
  async function save() {
    if (!v) return;
    setBusy(true); setError("");
    const r = await sendJson(`/api/productions/${prodId}/rider/venues`, "PUT", { tourStopId: v.tourStopId, notes, crewCalls: calls });
    setBusy(false);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "Couldn't save"); return; }
    setVenues(j); setEditing(false);
  }
  async function markRead() {
    if (!v) return;
    setBusy(true);
    const r = await sendJson(`/api/productions/${prodId}/rider/venues`, "PATCH", { tourStopId: v.tourStopId, read: true });
    setBusy(false);
    if (r.ok) setVenues(await r.json());
  }
  async function pdf() {
    if (!v) return;
    setBusy(true); setError("");
    try {
      const { exportRiderPdf } = await import("@/lib/riderPdf");
      await exportRiderPdf({
        productionName: prodName, logoUrl, rider: riderForVenue(rider, { crewCalls: v.crewCalls }), version: rider.nextVersion,
        contacts: rider.contacts, needs: rider.needs, pictures: rider.pictures, venueName: v.venueName, venueNotes: v.notes,
      });
    } catch { setError("Couldn't make the PDF. Try again."); }
    setBusy(false);
  }

  return (
    <section className="rounded-lg border p-4 space-y-3" style={card} aria-label="Each venue's rider">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Each venue&apos;s rider</h3>
          <p className="text-xs mt-0.5" style={muted}>Add notes for one venue under any section, or give it its own crew calls. They show on that venue&apos;s PDF only.</p>
        </div>
        <label className="text-xs" style={muted}>Venue
          <select className={`${inp} mt-1`} style={inpStyle} value={pick} onChange={e => open(e.target.value)}>
            <option value="">Pick a venue</option>
            {venues.map(x => <option key={venueKey(x)} value={venueKey(x)}>{x.stopNumber ? `${x.stopNumber}. ` : ""}{x.venueName}{x.city ? `, ${x.city}` : ""}{changes(x) ? ` · ${changes(x)} ${changes(x) === 1 ? "change" : "changes"}` : ""}{x.problems ? ` · ⚠ ${x.problems} ${x.problems === 1 ? "problem" : "problems"}` : ""}{x.unread ? ` · ${x.unread} new ${x.unread === 1 ? "answer" : "answers"}` : ""}</option>)}
          </select>
        </label>
      </div>

      {v && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={pdf} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>Download {v.venueName} PDF</button>
            {canEdit && !editing && <button type="button" onClick={() => setEditing(true)} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>Change for this venue</button>}
            {canEdit && !editing && <SendRider prodId={prodId} prodName={prodName} logoUrl={logoUrl} rider={rider} venue={v} onSent={load} />}
            {editing && <>
              <button type="button" disabled={busy} onClick={save} className="text-xs px-3 py-1.5 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save venue changes"}</button>
              <button type="button" onClick={() => open(pick)} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>Cancel</button>
            </>}
          </div>
          {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
          <p className="text-xs" style={muted}>
            {v.sentAt ? `V${v.sentVersion} sent ${fmt(v.sentAt)}${v.sentVersion !== null && v.sentVersion < rider.nextVersion ? ` · the rider has changed since: send V${rider.nextVersion}` : ""}` : "Not sent to this venue yet."}
            {v.viewedAt ? ` · venue opened the link ${fmt(v.viewedAt)}` : v.link ? " · link not opened yet" : ""}
          </p>

          <div className="rounded border p-3 space-y-2" style={border}>
            <p className="text-xs font-semibold uppercase tracking-widest" style={muted}>Crew calls at {v.venueName}</p>
            {editing ? (
              <>
                <label className="text-xs inline-flex items-center gap-2" style={muted}>
                  <input type="checkbox" checked={!!calls} onChange={e => setCalls(e.target.checked ? structuredClone(rider.crewCalls) : null)} /> Different crew calls at this venue
                </label>
                {calls && <CrewEditor calls={calls} onChange={setCalls} />}
              </>
            ) : <p className="text-xs" style={muted}>{v.crewCalls ? "Its own crew calls:" : "The rider's crew calls."}</p>}
            {!editing && v.crewCalls && <CrewView calls={v.crewCalls} />}
          </div>

          {Object.keys(v.replies).length > 0 && (
            <div className="rounded border p-3 space-y-2" style={border}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-widest" style={muted}>{v.venueName}&apos;s answers ({Object.keys(v.replies).length} of {sections.length} sections)</p>
                {canEdit && v.unread > 0 && <button type="button" disabled={busy} onClick={markRead} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>Mark {v.unread} as read</button>}
              </div>
              {sections.filter(s => v.replies[s.id]).map(s => {
                const a = v.replies[s.id];
                return (
                  <p key={s.id} className="text-sm text-white">
                    <span className="font-semibold uppercase text-xs tracking-wide" style={muted}>{s.title}: </span>
                    <span className={`font-semibold ${REPLY_STYLE[a.status]}`}>{REPLY_LABEL[a.status]}</span>
                    {!a.seenAt && <span className="ml-1 text-xs px-1.5 rounded bg-amber-500/20 text-amber-200">new</span>}
                    {a.text ? <span className="whitespace-pre-wrap">: {a.text}</span> : null}
                    <span className="text-xs" style={muted}> · {a.name}, {fmt(a.createdAt)} (V{a.version})</span>
                  </p>
                );
              })}
            </div>
          )}

          {sections.map(s => {
            const note = (editing ? notes[s.id] : v.notes[s.id]) ?? "";
            if (!editing && !note) return null;
            return (
              <label key={s.id} className="block text-xs" style={muted}>
                <span className="font-semibold uppercase tracking-wide">{s.title}</span>: note for {v.venueName}
                {editing
                  ? <textarea className={`${inp} mt-1`} style={inpStyle} rows={2} maxLength={4000} value={note} onChange={e => setNotes(n => ({ ...n, [s.id]: e.target.value }))} />
                  : <span className="block mt-1 text-sm text-white whitespace-pre-wrap">{note}</span>}
              </label>
            );
          })}
          {!editing && !Object.keys(v.notes).length && <p className="text-xs" style={muted}>No notes for this venue yet.</p>}
        </div>
      )}
    </section>
  );
}

// ── Stage 4: sending a venue its rider ──

type SendInfo = {
  venueName: string; version: number; mailReady: boolean; link: string | null;
  people: { key: string; name: string; group: string; hasEmail: boolean; ticked: boolean }[]; extra: string[];
  sends: { version: number; sentAt: string; sentByName: string | null; count: number; failed: number }[];
};

function SendRider({ prodId, prodName, logoUrl, rider, venue, onSent }: { prodId: number; prodName: string; logoUrl: string | null; rider: Rider; venue: VenueRow; onSent: () => void }) {
  const [info, setInfo] = useState<SendInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<Set<string>>(new Set());
  const [extra, setExtra] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const stop = venue.tourStopId ?? "show";
  const [check, setCheck] = useState<StopRow | null>(null);

  async function start() {
    setOpen(true); setError(""); setNote("");
    // Stage 7: anything that won't work at this venue, shown before sending
    fetch(`/api/productions/${prodId}/rider/check`).then(r => (r.ok ? r.json() : [])).then((rows: StopRow[]) => setCheck(rows.find(x => x.tourStopId === venue.tourStopId) ?? null)).catch(() => {});
    const r = await fetch(`/api/productions/${prodId}/rider/venues/send?stop=${stop}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "Couldn't load who it can go to"); return; }
    setInfo(j); setTo(new Set(j.people.filter((p: SendInfo["people"][number]) => p.ticked).map((p: SendInfo["people"][number]) => p.key))); setExtra(j.extra.join("\n"));
  }
  async function copyLink() {
    setError("");
    const r = await sendJson(`/api/productions/${prodId}/rider/venues/send`, "POST", { stop, linkOnly: true });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "Couldn't make the link"); return; }
    await navigator.clipboard?.writeText(j.link).catch(() => {});
    setNote(`Link copied: ${j.link}`); onSent();
  }
  async function send() {
    if (!info) return;
    setBusy(true); setError(""); setNote("");
    try {
      const { riderPdfBase64 } = await import("@/lib/riderPdf");
      const pdf = await riderPdfBase64({
        productionName: prodName, logoUrl, rider: riderForVenue(rider, { crewCalls: venue.crewCalls }), version: info.version,
        contacts: rider.contacts, needs: rider.needs, pictures: rider.pictures, venueName: venue.venueName, venueNotes: venue.notes,
      });
      const r = await sendJson(`/api/productions/${prodId}/rider/venues/send`, "POST", { stop, pdf, version: info.version, to: [...to], extra: extra.split(/[\s,;]+/).filter(Boolean), message });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? "Couldn't send"); return; }
      setNote(`Sent V${j.version} to ${j.sent} ${j.sent === 1 ? "person" : "people"}${j.failed.length ? `. Didn't reach: ${j.failed.map((f: { email: string }) => f.email).join(", ")}` : ""}.`);
      setOpen(false); onSent();
    } catch { setError("Couldn't make the PDF. Try again."); } finally { setBusy(false); }
  }

  if (!open) return (
    <>
      <button type="button" onClick={start} className="text-xs px-3 py-1.5 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Send to {venue.venueName}</button>
      <button type="button" onClick={copyLink} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>{venue.link ? "Copy venue link" : "Make venue link"}</button>
      {note && <p className="text-xs text-green-300 w-full" role="status">{note}</p>}
      {error && <p className="text-xs text-red-400 w-full" role="alert">{error}</p>}
    </>
  );
  const groups = info ? [...new Set(info.people.map(p => p.group))] : [];
  return (
    <div className="w-full rounded border p-3 space-y-3" style={border}>
      <p className="text-sm font-semibold text-white">Send the rider to {venue.venueName}{info ? ` as V${info.version}` : ""}</p>
      {!info && !error && <p className="text-xs" style={muted}>Loading…</p>}
      {check && check.result !== "pass" && check.result !== "none" && (
        <p className={`text-xs px-2 py-1 rounded ${RESULT_STYLE[check.result]}`}>Check against {venue.venueName}: {check.summary}. See Check against venues below.</p>
      )}
      {info && (
        <>
          {!info.mailReady && <p className="text-xs text-amber-200">Email isn&apos;t set up on this Hub. Download the PDF and copy the link instead.</p>}
          {groups.map(g => (
            <div key={g}>
              <p className="text-xs font-semibold uppercase tracking-widest" style={muted}>{g}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 mt-1">
                {info.people.filter(p => p.group === g).map(p => (
                  <label key={p.key} className="text-xs inline-flex items-center gap-2" style={muted}>
                    <input type="checkbox" disabled={!p.hasEmail} checked={to.has(p.key)} onChange={e => setTo(s => { const n = new Set(s); if (e.target.checked) n.add(p.key); else n.delete(p.key); return n; })} />
                    <span className={p.hasEmail ? "text-white" : ""}>{p.name}</span>{!p.hasEmail && <span>(no email)</span>}
                  </label>
                ))}
              </div>
            </div>
          ))}
          {!info.people.some(p => p.group === "Venue") && <p className="text-xs" style={muted}>This venue has no contacts in the venue directory. Type their email below.</p>}
          <label className="block text-xs" style={muted}>Other email addresses, one per line
            <textarea className={`${inp} mt-1`} style={inpStyle} rows={2} value={extra} onChange={e => setExtra(e.target.value)} />
          </label>
          <label className="block text-xs" style={muted}>Message (optional)
            <textarea className={`${inp} mt-1`} style={inpStyle} rows={3} maxLength={2000} value={message} onChange={e => setMessage(e.target.value)} />
          </label>
          <p className="text-xs" style={muted}>They get the PDF and a link to read it online and answer each section. {venue.tourStopId ? "A stop still in Triage moves to Rider released on the Advancing board." : "If Advancing is still in Triage it moves to Rider released."}</p>
          {info.sends.length > 0 && (
            <div className="text-xs" style={muted}>
              <p className="font-semibold uppercase tracking-widest">Sent before</p>
              {info.sends.map((s, i) => <p key={i}>V{s.version} · {fmt(s.sentAt)} · {s.count} {s.count === 1 ? "person" : "people"}{s.sentByName ? ` · by ${s.sentByName}` : ""}{s.failed ? ` · ${s.failed} didn't arrive` : ""}</p>)}
            </div>
          )}
        </>
      )}
      {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy || !info || !info.mailReady} onClick={send} className="text-xs px-3 py-1.5 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Sending…" : "Send"}</button>
        <button type="button" onClick={() => setOpen(false)} className={btn} style={{ ...border, color: "var(--psg-muted)" }}>Cancel</button>
      </div>
    </div>
  );
}

// ── Stage 7: the rider against each venue ──

type StopRow = StopCheck & { tourStopId: number | null; stopNumber: number | null; venueName: string; city: string | null; inDirectory: boolean };
const RESULT_STYLE: Record<Result | "none", string> = {
  pass: "bg-green-900/50 text-green-300", tight: "bg-amber-900/50 text-amber-200", fail: "bg-red-900/50 text-red-300", unknown: "bg-slate-700/60 text-slate-200", none: "bg-slate-800 text-slate-400",
};
const STOP_TEXT: Record<Result | "none", string> = { ...RESULT_TEXT, pass: "Looks fine", fail: "Won't work", unknown: "Things to ask", none: "Nothing to check" };

function CheckPanel({ prodId, updatedAt }: { prodId: number; updatedAt: string }) {
  const [rows, setRows] = useState<StopRow[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/productions/${prodId}/rider/check`).then(r => (r.ok ? r.json() : [])).then(setRows).catch(() => setRows([]));
  }, [prodId, updatedAt]);
  if (!rows?.length) return null;
  const bad = rows.filter(r => r.result === "fail").length;
  return (
    <section className="rounded-lg border p-4 space-y-2" style={card} aria-label="The rider against each venue">
      <div>
        <h3 className="text-sm font-semibold text-white">Check against venues</h3>
        <p className="text-xs mt-0.5" style={muted}>Tour needs (the fit check), power, each venue&apos;s known issues and problems it has raised on the rider. {bad ? `${bad} ${bad === 1 ? "venue has" : "venues have"} something that won't work.` : ""}</p>
      </div>
      {rows.map(r => {
        const key = String(r.tourStopId ?? "show");
        const isOpen = open === key;
        return (
          <div key={key} className="rounded border" style={border}>
            <button type="button" onClick={() => setOpen(isOpen ? null : key)} className="w-full flex flex-wrap items-center gap-2 p-2 text-left" aria-expanded={isOpen}>
              <span className={`text-xs px-2 py-0.5 rounded ${RESULT_STYLE[r.result]}`}>{STOP_TEXT[r.result]}</span>
              <span className="text-sm text-white">{r.stopNumber ? `${r.stopNumber}. ` : ""}{r.venueName}{r.city ? `, ${r.city}` : ""}</span>
              <span className="text-xs" style={muted}>{r.inDirectory ? r.summary : "Not in the venue directory: nothing to check against"}</span>
            </button>
            {isOpen && (
              <div className="px-3 pb-3 space-y-2 text-xs">
                {r.fit.lines.length > 0 && (
                  <table className="w-full"><tbody>{r.fit.lines.map(l => (
                    <tr key={l.key}><td className="py-0.5 pr-2" style={muted}>{l.label}</td><td className="pr-2 text-white">needs {l.need}</td><td className="pr-2 text-white">{l.have ?? "?"}</td><td><span className={`px-1.5 rounded ${RESULT_STYLE[l.result]}`}>{RESULT_TEXT[l.result]}</span> <span style={muted}>{l.why}</span></td></tr>
                  ))}</tbody></table>
                )}
                {r.power.length > 0 && (
                  <table className="w-full"><tbody>{r.power.map((p, i) => (
                    <tr key={i}><td className="py-0.5 pr-2" style={muted}>{p.dept} power</td><td className="pr-2 text-white">{p.supply}</td><td><span className={`px-1.5 rounded ${RESULT_STYLE[p.result]}`}>{p.result === "pass" ? "Listed" : RESULT_TEXT[p.result]}</span> <span style={muted}>{p.why}</span></td></tr>
                  ))}</tbody></table>
                )}
                {r.venueNotes.map((n, i) => <p key={i} className="text-amber-200">Known at this venue: {n}</p>)}
                {r.problems > 0 && <p className="text-red-300">The venue has raised {r.problems} {r.problems === 1 ? "problem" : "problems"} on the rider: pick it under Each venue&apos;s rider to read them.</p>}
                {!r.fit.lines.length && !r.power.length && <p style={muted}>Add Tour needs and power to the rider to check this venue.</p>}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** Pictures under a section (drawings, photos): shown on the page, printed in the PDF after the wording.
 *  Added, captioned and removed straight away while editing (not with Save rider). */
function Pictures({ prodId, sectionId, editing, pictures, all, onChange }: {
  prodId: number; sectionId: string; editing: boolean; pictures: RiderPictureInfo[]; all: RiderPictureInfo[]; onChange: (all: RiderPictureInfo[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function add(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true); setError("");
    let list = all;
    const upload = async (name: string, caption: string, dataUrl: string, w: number, h: number) => {
      const r = await sendJson(`/api/productions/${prodId}/rider/pictures`, "POST", { sectionId, caption, width: w, height: h, photo: { name, dataUrl } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? `Couldn't add ${name}`); return false; }
      list = [...list, j.picture];
      onChange(list);
      return true;
    };
    for (const file of Array.from(files)) {
      const base = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
      if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
        // A PDF drawing: each page goes in as its own picture, drawn here in the browser
        if (file.size > 40 * 1024 * 1024) { setError(`${file.name} is too big (40 MB at most)`); continue; }
        let pages: { dataUrl: string; w: number; h: number }[];
        try { pages = await pdfPages(file, PICTURE_LIMITS.perSection - list.filter(p => p.sectionId === sectionId).length); } catch { setError(`${file.name} didn't open as a PDF`); continue; }
        if (!pages.length) { setError(`No room for ${file.name}: up to ${PICTURE_LIMITS.perSection} pictures in a section`); continue; }
        for (let i = 0; i < pages.length; i++) {
          const pg = pages[i];
          if (!await upload(`${base}${pages.length > 1 ? ` p${i + 1}` : ""}.${pg.dataUrl.startsWith("data:image/png") ? "png" : "jpg"}`, pages.length > 1 ? `${base}, page ${i + 1}` : base, pg.dataUrl, pg.w, pg.h)) break;
        }
        continue;
      }
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setError(`${file.name}: pictures need to be a PDF, JPEG, PNG or WebP`); continue; }
      if (file.size > 6 * 1024 * 1024) { setError(`${file.name} is too big (6 MB at most)`); continue; }
      const dataUrl = await new Promise<string>(resolve => { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result)); fr.readAsDataURL(file); });
      const size = await new Promise<{ w: number; h: number } | null>(resolve => { const i = new window.Image(); i.onload = () => resolve({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => resolve(null); i.src = dataUrl; });
      if (!size) { setError(`${file.name} didn't open`); continue; }
      await upload(file.name, base, dataUrl, size.w, size.h);
    }
    setBusy(false);
  }
  async function caption(p: RiderPictureInfo, text: string) {
    if (text.trim() === p.caption) return;
    const r = await sendJson(`/api/productions/${prodId}/rider/pictures/${p.id}`, "PATCH", { caption: text });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "Couldn't change the caption"); return; }
    onChange(all.map(x => (x.id === p.id ? { ...x, caption: j.caption } : x)));
  }
  async function remove(p: RiderPictureInfo) {
    if (!await confirmDialog(`Take ${p.caption ? `"${p.caption}"` : "this picture"} off the rider? It goes straight away.`)) return;
    const r = await fetch(`/api/productions/${prodId}/rider/pictures/${p.id}`, { method: "DELETE" });
    if (!r.ok) { setError("Couldn't take it off"); return; }
    onChange(all.filter(x => x.id !== p.id));
  }
  return (
    <div className="space-y-2">
      {pictures.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {pictures.map(p => (
            <figure key={p.id} className="rounded border p-2 space-y-2" style={border}>
              {editing
                ? <input className={`${inp} text-xs`} style={inpStyle} maxLength={200} defaultValue={p.caption} placeholder="Caption (printed above it)" aria-label="Picture caption" onBlur={e => caption(p, e.target.value)} />
                : p.caption && <figcaption className="text-xs font-semibold text-white">{p.caption}</figcaption>}
              <a href={p.url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- a private file behind the Hub's login */}
                <img src={p.url} alt={p.caption || "Rider picture"} loading="lazy" className="w-full h-auto rounded bg-white" />
              </a>
              {editing && <button type="button" onClick={() => remove(p)} className="text-xs text-red-400">Remove picture</button>}
            </figure>
          ))}
        </div>
      )}
      {editing && (
        <div className="flex flex-wrap items-center gap-2">
          <label className={`${btn} cursor-pointer`} style={{ ...border, color: "var(--psg-muted)" }}>
            {busy ? "Adding…" : "+ Add a picture or PDF drawing"}
            <input type="file" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy} onChange={e => { void add(e.target.files); e.target.value = ""; }} />
          </label>
          <span className="text-xs" style={muted}>A PDF drawing (each page becomes a picture) or a photo (JPEG, PNG or WebP), e.g. the sound mix position. It prints after this section&apos;s wording.</span>
        </div>
      )}
      {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
    </div>
  );
}

/** The pages of a PDF drawing as pictures, at most `room` of them: drawn about 2400px on the long side
 *  (sharp in print), as PNG, or JPEG when a busy page would pass the 6 MB picture limit. */
async function pdfPages(file: File, room: number) {
  if (room <= 0) return [];
  const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  const out: { dataUrl: string; w: number; h: number }[] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, room); n++) {
    const vp = (await pdf.getPage(n)).getViewport({ scale: 1 });
    const scale = Math.min(6, 2400 / Math.max(vp.width, vp.height));
    let dataUrl = await renderPageAsImage(pdf, n, { scale, toDataURL: true });
    if (dataUrl.length > 7.5 * 1024 * 1024) dataUrl = await renderPageAsImage(pdf, n, { scale, format: "jpeg", quality: 0.85, toDataURL: true });
    out.push({ dataUrl, w: Math.round(vp.width * scale), h: Math.round(vp.height * scale) });
  }
  return out;
}
