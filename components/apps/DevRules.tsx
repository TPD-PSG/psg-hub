"use client";

// Apps development stage 8 (15 Dec 2026): the app's "Rules and brand" tab. Legal documents with their versions
// (current, waiting, drafts and history), prices and fees, the decisions log, and the brand kit linked to the app's
// Marketing brand.
import { useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Plus } from "lucide-react";
import { dayText, type DevAppView } from "@/lib/devAppsCore";
import { DOC_KINDS, currentDocs, docKindLabel, neededKinds, splitPrices, type DecisionView, type DocKind, type LegalDocView, type PriceView, type RulesView } from "@/lib/devRulesCore";
import { SidePanel, bad, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, good, inputCls, inputStyle, muted } from "@/components/apps/AppsUi";

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block text-sm"><span className="text-white font-semibold">{label}</span>{hint && <span className="text-xs ml-2" style={muted}>{hint}</span>}<div className="mt-1">{children}</div></label>
);
const Section = ({ title, right, children, note }: { title: string; right?: React.ReactNode; children: React.ReactNode; note?: string }) => (
  <section className="rounded-xl border p-4" style={card} aria-label={title}>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-1"><h2 className="text-base font-bold text-white m-0">{title}</h2>{right}</div>
    {note && <p className="text-xs m-0 mb-2" style={muted}>{note}</p>}
    {children}
  </section>
);
const NEED_WORDS: Partial<Record<DocKind, string>> = { privacy: "a privacy notice", terms: "terms of service", dpia: "a DPIA for its children's data" };
const linkStyle = { color: "#C9D2F0" };
const TODAY = () => new Date().toISOString().slice(0, 10);
type Panel = null | { doc: LegalDocView | null; kind?: DocKind } | { decision: DecisionView | null } | { price: PriceView | null } | "kit";

export function RulesTab({ app, initial, canManage, today = TODAY() }: { app: DevAppView; initial: RulesView; canManage: boolean; today?: string }) {
  const [rules, setRules] = useState(initial);
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openHistory, setOpenHistory] = useState<Set<string>>(new Set());
  const base = `/api/apps/dev/${app.key}`;

  async function send(url: string, method: string, body?: unknown) {
    setBusy(true); setError(null);
    try {
      const form = body instanceof FormData;
      const res = await fetch(url, { method, headers: form || body === undefined ? undefined : { "content-type": "application/json" }, body: form ? body : body === undefined ? undefined : JSON.stringify(body) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
      if (json && Array.isArray(json.docs)) setRules(json);
      else setRules(await (await fetch(`${base}/rules`, { cache: "no-store" })).json());
      setPanel(null);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); return false; }
    finally { setBusy(false); }
  }

  const current = currentDocs(rules.docs, today);
  const needed = neededKinds(app.stage, rules.kit.childrensData);
  const shownKinds = DOC_KINDS.map(k => k.key).filter(k => needed.includes(k) || rules.docs.some(d => d.kind === k));
  const prices = splitPrices(rules.prices, today);
  const missing = needed.filter(k => !current.has(k));

  return (
    <div className="space-y-4">
      {error && !panel && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-start">
        <div className="space-y-4">
          <Section title="Legal documents"
            note={needed.length ? `${app.name} needs ${needed.map(k => NEED_WORDS[k] ?? docKindLabel(k).toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1")}${app.stage === "launching" || app.stage === "live" ? ` now it's ${app.stage}` : ""}. The words live on the app's own site; the Hub keeps each version and when it took effect.` : "The words live on the app's own site; the Hub keeps each version and when it took effect."}
            right={canManage ? <button type="button" onClick={() => { setError(null); setPanel({ doc: null }); }} className={btnGhost} style={btnGhostStyle}><Plus size={13} aria-hidden /> Add a version</button> : undefined}>
            {missing.length > 0 && <p className="text-sm m-0 mb-2" style={bad}>Missing: {missing.map(docKindLabel).join(", ")}.</p>}
            {shownKinds.length === 0 ? <p className="text-sm m-0" style={muted}>No documents yet.</p> : (
              <ul className="m-0 p-0 list-none">
                {shownKinds.map(kind => {
                  const cur = current.get(kind);
                  const versions = rules.docs.filter(d => d.kind === kind);
                  const waiting = versions.filter(d => d.status === "live" && d.effectiveOn > today);
                  const drafts = versions.filter(d => d.status === "draft");
                  const older = versions.filter(d => d !== cur && !waiting.includes(d) && !drafts.includes(d));
                  const open = openHistory.has(kind);
                  return (
                    <li key={kind} className="py-2.5 border-t text-sm" style={{ borderColor: "var(--psg-card-border)" }} aria-label={docKindLabel(kind)}>
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-white font-semibold min-w-[11rem]">{docKindLabel(kind)}</span>
                        {cur ? <DocLine d={cur} app={app} canManage={canManage} onEdit={() => { setError(null); setPanel({ doc: cur }); }} />
                          : <span style={needed.includes(kind) ? bad : muted}>Not written yet</span>}
                        {canManage && <button type="button" onClick={() => { setError(null); setPanel({ doc: null, kind }); }} className="ml-auto text-xs font-bold" style={linkStyle}>New version</button>}
                      </div>
                      {waiting.map(d => <div key={d.id} className="mt-1 text-xs flex flex-wrap gap-x-2" style={muted}><span style={{ color: "#F6C431" }}>Waiting:</span><DocLine d={d} app={app} canManage={canManage} small onEdit={() => { setError(null); setPanel({ doc: d }); }} /></div>)}
                      {drafts.map(d => <div key={d.id} className="mt-1 text-xs flex flex-wrap gap-x-2" style={muted}><span>Draft:</span><DocLine d={d} app={app} canManage={canManage} small onEdit={() => { setError(null); setPanel({ doc: d }); }} /></div>)}
                      {older.length > 0 && (
                        <div className="mt-1">
                          <button type="button" aria-expanded={open} className="text-xs font-bold" style={linkStyle}
                            onClick={() => setOpenHistory(s => { const n = new Set(s); if (n.has(kind)) n.delete(kind); else n.add(kind); return n; })}>
                            {open ? "Hide" : "Show"} {older.length} earlier version{older.length > 1 ? "s" : ""}
                          </button>
                          {open && <ul className="m-0 mt-1 pl-3 list-none text-xs" style={muted}>{older.map(d => <li key={d.id} className="py-0.5"><DocLine d={d} app={app} canManage={canManage} small onEdit={() => { setError(null); setPanel({ doc: d }); }} /></li>)}</ul>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title="Prices and fees" note="What customers pay now. When a price changes, give the old one an end date and add the new one: the old one stays below."
            right={canManage ? <button type="button" onClick={() => { setError(null); setPanel({ price: null }); }} className={btnGhost} style={btnGhostStyle}><Plus size={13} aria-hidden /> Add a price</button> : undefined}>
            {rules.prices.length === 0 ? <p className="text-sm m-0" style={muted}>No prices yet{app.money ? ` (Overview says: ${app.money})` : ""}.</p> : (
              <>
                <PriceList list={prices.now} canManage={canManage} onEdit={p => { setError(null); setPanel({ price: p }); }} empty="Nothing on now." />
                {prices.later.length > 0 && <><h3 className="text-xs uppercase tracking-wider m-0 mt-3" style={muted}>Starting later</h3><PriceList list={prices.later} canManage={canManage} onEdit={p => { setError(null); setPanel({ price: p }); }} /></>}
                {prices.ended.length > 0 && <><h3 className="text-xs uppercase tracking-wider m-0 mt-3" style={muted}>Earlier prices</h3><PriceList list={prices.ended} canManage={canManage} dim onEdit={p => { setError(null); setPanel({ price: p }); }} /></>}
              </>
            )}
          </Section>

          <Section title="Decisions log" note="What was decided about the app, when and why, so it isn't argued again."
            right={canManage ? <button type="button" onClick={() => { setError(null); setPanel({ decision: null }); }} className={btnGhost} style={btnGhostStyle}><Plus size={13} aria-hidden /> Add a decision</button> : undefined}>
            {rules.decisions.length === 0 ? <p className="text-sm m-0" style={muted}>No decisions written down yet.</p> : (
              <ul className="m-0 p-0 list-none">
                {rules.decisions.map(d => (
                  <li key={d.id} className="py-2 border-t text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                    <div className="flex gap-3 items-baseline">
                      <span className="text-xs shrink-0 w-24" style={muted}>{dayText(d.decidedOn, true)}</span>
                      <span className="flex-1 min-w-0"><span className="text-white font-semibold">{d.title}</span>
                        {d.why && <span className="block text-xs whitespace-pre-line mt-0.5" style={muted}>{d.why}</span>}
                        {d.who && <span className="block text-xs mt-0.5" style={muted}>{d.who}</span>}</span>
                      {canManage && <button type="button" onClick={() => { setError(null); setPanel({ decision: d }); }} className="text-xs font-bold" style={linkStyle}>Edit</button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <Section title="Brand kit" right={canManage ? <button type="button" onClick={() => { setError(null); setPanel("kit"); }} className={btnGhost} style={btnGhostStyle}>Edit</button> : undefined}>
          <BrandKit app={app} rules={rules} canManage={canManage} busy={busy} onMake={() => void send(`${base}/brand`, "POST")} />
        </Section>
      </div>

      {panel && typeof panel === "object" && "doc" in panel && (
        <DocForm d={panel.doc} kind={panel.kind} busy={busy} error={error} onClose={() => setPanel(null)}
          onSave={fd => void send(panel.doc ? `${base}/rules/${panel.doc.id}?type=doc` : `${base}/rules`, panel.doc ? "PATCH" : "POST", fd)}
          onDelete={panel.doc ? () => void send(`${base}/rules/${panel.doc!.id}?type=doc`, "DELETE") : undefined} />
      )}
      {panel && typeof panel === "object" && "decision" in panel && (
        <DecisionForm d={panel.decision} busy={busy} error={error} onClose={() => setPanel(null)}
          onSave={b => void send(panel.decision ? `${base}/rules/${panel.decision.id}?type=decision` : `${base}/rules`, panel.decision ? "PATCH" : "POST", { ...b, type: "decision" })}
          onDelete={panel.decision ? () => void send(`${base}/rules/${panel.decision!.id}?type=decision`, "DELETE") : undefined} />
      )}
      {panel && typeof panel === "object" && "price" in panel && (
        <PriceForm p={panel.price} busy={busy} error={error} onClose={() => setPanel(null)}
          onSave={b => void send(panel.price ? `${base}/rules/${panel.price.id}?type=price` : `${base}/rules`, panel.price ? "PATCH" : "POST", { ...b, type: "price" })}
          onDelete={panel.price ? () => void send(`${base}/rules/${panel.price!.id}?type=price`, "DELETE") : undefined} />
      )}
      {panel === "kit" && <KitForm rules={rules} busy={busy} error={error} onClose={() => setPanel(null)} onSave={b => void send(`${base}/brand`, "PATCH", b)} />}
    </div>
  );
}

function DocLine({ d, app, canManage, onEdit, small }: { d: LegalDocView; app: DevAppView; canManage: boolean; onEdit: () => void; small?: boolean }) {
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-2 ${small ? "" : "text-sm"}`}>
      <span className={small ? "" : "text-white"}>Version {d.version}{d.title ? ` · ${d.title}` : ""}</span>
      <span style={muted}>from {dayText(d.effectiveOn, true)}</span>
      {d.url && <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 no-underline" style={linkStyle}>Page<ExternalLink size={11} aria-hidden /></a>}
      {d.hasFile && <a href={`/api/apps/dev/${app.key}/rules/${d.id}/file`} className="inline-flex items-center gap-0.5 no-underline" style={linkStyle}><Download size={11} aria-hidden />{d.fileName ?? "File"}</a>}
      {d.note && <span className="text-xs" style={muted} title={d.note}>{d.note.length > 90 ? `${d.note.slice(0, 90)}…` : d.note}</span>}
      {canManage && <button type="button" onClick={onEdit} className="text-xs font-bold" style={linkStyle} aria-label={`Edit ${docKindLabel(d.kind)} version ${d.version}`}>Edit</button>}
    </span>
  );
}

function PriceList({ list, canManage, onEdit, dim, empty }: { list: PriceView[]; canManage: boolean; onEdit: (p: PriceView) => void; dim?: boolean; empty?: string }) {
  if (!list.length) return empty ? <p className="text-sm m-0" style={muted}>{empty}</p> : null;
  return (
    <ul className="m-0 p-0 list-none">
      {list.map(p => (
        <li key={p.id} className="py-2 border-t text-sm flex flex-wrap items-baseline gap-x-3" style={{ borderColor: "var(--psg-card-border)", opacity: dim ? 0.7 : 1 }}>
          <span className="text-white font-semibold min-w-[9rem]">{p.name}</span>
          <span className="text-white">{p.price}</span>
          <span className="text-xs" style={muted}>{[p.fromDate && `from ${dayText(p.fromDate, true)}`, p.untilDate && `until ${dayText(p.untilDate, true)}`, p.note].filter(Boolean).join(" · ")}</span>
          {canManage && <button type="button" onClick={() => onEdit(p)} className="ml-auto text-xs font-bold" style={linkStyle}>Edit</button>}
        </li>
      ))}
    </ul>
  );
}

function BrandKit({ app, rules, canManage, busy, onMake }: { app: DevAppView; rules: RulesView; canManage: boolean; busy: boolean; onMake: () => void }) {
  const k = rules.kit;
  const colour = k.brand?.color ?? app.colour;
  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="text-xs uppercase tracking-wider" style={muted}>Marketing brand</div>
        {k.brand ? (
          <p className="m-0 mt-0.5"><span className="text-white font-semibold">{k.brand.name}</span> <Link href="/marketing?tab=brands" className="text-xs font-bold no-underline" style={linkStyle}>Open in Marketing →</Link></p>
        ) : (
          <div className="mt-0.5">
            <p className="m-0" style={muted}>Not linked yet. Its logos and colour come from its Marketing brand, and posts and adverts for it are made there.</p>
            {canManage && <button type="button" disabled={busy} onClick={onMake} className={`${btnGhost} mt-2`} style={btnGhostStyle}><Plus size={13} aria-hidden /> Make a Marketing brand for {app.name}</button>}
          </div>
        )}
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider" style={muted}>Colour</div>
        {colour ? <p className="m-0 mt-0.5 flex items-center gap-2"><span className="inline-block w-5 h-5 rounded border" style={{ background: colour, borderColor: "var(--psg-card-border)" }} aria-hidden /><span className="text-white font-mono">{colour.toUpperCase()}</span>{k.brand?.color && app.colour && k.brand.color.toLowerCase() !== app.colour.toLowerCase() && <span className="text-xs" style={muted}>(the Apps area uses {app.colour.toUpperCase()})</span>}</p> : <p className="m-0" style={muted}>—</p>}
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider" style={muted}>Logos</div>
        {k.brand && k.brand.logos.length ? (
          <ul className="m-0 mt-1 p-0 list-none flex flex-wrap gap-2">
            {k.brand.logos.map(l => (
              <li key={l.id} className="rounded border p-1.5 text-center" style={{ borderColor: "var(--psg-card-border)", background: "#fff", width: 96 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/apps/dev/${app.key}/brand/logo/${l.id}`} alt={l.title} className="block mx-auto max-h-12 max-w-full object-contain" />
                <span className="block text-[10px] mt-1 truncate" style={{ color: "#333" }}>{l.title}</span>
              </li>
            ))}
          </ul>
        ) : <p className="m-0 mt-0.5" style={muted}>{k.brand ? <>None yet: add them in <Link href="/marketing?tab=assets" style={linkStyle}>Marketing › Assets</Link> as a logo for {k.brand.name}.</> : "None yet."}</p>}
        {app.iconUrl && <p className="m-0 mt-1 text-xs" style={muted}>App icon: <a href={app.iconUrl} target="_blank" rel="noopener noreferrer" style={linkStyle}>{app.iconUrl.split("/").pop()}</a></p>}
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider" style={muted}>Taglines</div>
        {k.taglines.length ? <ul className="m-0 mt-0.5 pl-4 text-white">{k.taglines.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="m-0 mt-0.5" style={muted}>{app.tagline ? `None yet (its short line is "${app.tagline}")` : "None yet."}</p>}
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider" style={muted}>&ldquo;A Production Solutions Group product&rdquo;</div>
        <p className="m-0 mt-0.5" style={k.psgLine ? good : muted}>{k.psgLine ? "Yes, it carries the line" : "No, it doesn't carry the line"}</p>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider" style={muted}>Children&rsquo;s data</div>
        <p className="m-0 mt-0.5 text-white">{k.childrensData ? "Holds children's data, so it needs a DPIA" : "Doesn't hold children's data"}</p>
      </div>
    </div>
  );
}

function DocForm({ d, kind, busy, error, onClose, onSave, onDelete }: { d: LegalDocView | null; kind?: DocKind; busy: boolean; error: string | null; onClose: () => void; onSave: (fd: FormData) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ kind: d?.kind ?? kind ?? "privacy", version: d?.version ?? "", effectiveOn: d?.effectiveOn ?? TODAY(), status: d?.status ?? "live", title: d?.title ?? "", url: d?.url ?? "", note: d?.note ?? "" });
  const [file, setFile] = useState<File | null>(null);
  return (
    <SidePanel title={d ? `${docKindLabel(d.kind)} ${d.version}` : "Add a version"} onClose={onClose}>
      <form className="space-y-3" onSubmit={e => {
        e.preventDefault();
        const fd = new FormData();
        if (!d) fd.set("type", "doc");
        for (const [k, v] of Object.entries(f)) fd.set(k, v);
        if (file) fd.set("file", file);
        onSave(fd);
      }}>
        <Field label="Document">
          <select value={f.kind} disabled={!!d} onChange={e => setF(x => ({ ...x, kind: e.target.value as DocKind }))} className={inputCls} style={inputStyle}>
            {DOC_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Version"><input required value={f.version} maxLength={40} onChange={e => setF(x => ({ ...x, version: e.target.value }))} className={inputCls} style={inputStyle} placeholder="1.0" /></Field>
          <Field label="Took effect"><input required type="date" value={f.effectiveOn} onChange={e => setF(x => ({ ...x, effectiveOn: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        </div>
        <Field label="Name" hint="optional, e.g. Holding page"><input value={f.title} maxLength={120} onChange={e => setF(x => ({ ...x, title: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Link to the live page"><input value={f.url} maxLength={500} onChange={e => setF(x => ({ ...x, url: e.target.value }))} className={inputCls} style={inputStyle} placeholder="https://…" /></Field>
        <Field label={d?.hasFile ? "Replace the file" : "File"} hint="optional: PDF, Word or text, up to 10 MB">
          <input type="file" accept=".pdf,.doc,.docx,.txt,.md,.png,.jpg,.jpeg" onChange={e => setFile(e.target.files?.[0] ?? null)} className="text-sm text-white" />
        </Field>
        <fieldset className="text-sm">
          <legend className="text-white font-semibold">Status</legend>
          <label className="mr-4 text-white"><input type="radio" name="status" checked={f.status === "live"} onChange={() => setF(x => ({ ...x, status: "live" }))} /> Live</label>
          <label className="text-white"><input type="radio" name="status" checked={f.status === "draft"} onChange={() => setF(x => ({ ...x, status: "draft" }))} /> Draft (not on the site yet)</label>
        </fieldset>
        <Field label="Note"><textarea value={f.note} maxLength={500} rows={3} onChange={e => setF(x => ({ ...x, note: e.target.value }))} className={inputCls} style={inputStyle} placeholder="What changed, who checked it" /></Field>
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Save"}</button>
          {onDelete && <button type="button" disabled={busy} onClick={() => { if (confirm(`Remove ${docKindLabel(d!.kind)} version ${d!.version} from the Hub? The app's own page isn't changed.`)) onDelete(); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}>Remove</button>}
        </div>
      </form>
    </SidePanel>
  );
}

function DecisionForm({ d, busy, error, onClose, onSave, onDelete }: { d: DecisionView | null; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ decidedOn: d?.decidedOn ?? TODAY(), title: d?.title ?? "", why: d?.why ?? "", who: d?.who ?? "" });
  return (
    <SidePanel title={d ? "Decision" : "Add a decision"} onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
        <Field label="What was decided"><input required value={f.title} maxLength={300} onChange={e => setF(x => ({ ...x, title: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="When"><input required type="date" value={f.decidedOn} onChange={e => setF(x => ({ ...x, decidedOn: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Why"><textarea value={f.why} maxLength={2000} rows={4} onChange={e => setF(x => ({ ...x, why: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Who decided" hint="empty = you"><input value={f.who} maxLength={120} onChange={e => setF(x => ({ ...x, who: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Save"}</button>
          {onDelete && <button type="button" disabled={busy} onClick={() => { if (confirm("Remove this decision?")) onDelete(); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}>Remove</button>}
        </div>
      </form>
    </SidePanel>
  );
}

function PriceForm({ p, busy, error, onClose, onSave, onDelete }: { p: PriceView | null; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ name: p?.name ?? "", price: p?.price ?? "", fromDate: p?.fromDate ?? "", untilDate: p?.untilDate ?? "", note: p?.note ?? "" });
  return (
    <SidePanel title={p ? p.name : "Add a price"} onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
        <Field label="What for" hint="e.g. Booking fee, Venue plan"><input required value={f.name} maxLength={120} onChange={e => setF(x => ({ ...x, name: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Price" hint="in words, e.g. 75p a ticket + 2.5%"><input required value={f.price} maxLength={160} onChange={e => setF(x => ({ ...x, price: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From"><input type="date" value={f.fromDate} onChange={e => setF(x => ({ ...x, fromDate: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
          <Field label="Until" hint="when it ends"><input type="date" value={f.untilDate} onChange={e => setF(x => ({ ...x, untilDate: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        </div>
        <Field label="Note"><input value={f.note} maxLength={300} onChange={e => setF(x => ({ ...x, note: e.target.value }))} className={inputCls} style={inputStyle} placeholder="e.g. + VAT, founding customers only" /></Field>
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Save"}</button>
          {onDelete && <button type="button" disabled={busy} onClick={() => { if (confirm(`Remove ${p!.name}? To keep it as an earlier price, give it an Until date instead.`)) onDelete(); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}>Remove</button>}
        </div>
      </form>
    </SidePanel>
  );
}

function KitForm({ rules, busy, error, onClose, onSave }: { rules: RulesView; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const k = rules.kit;
  const [f, setF] = useState({ brandId: k.brand?.id ? String(k.brand.id) : "", taglines: k.taglines.join("\n"), psgLine: k.psgLine, childrensData: k.childrensData });
  return (
    <SidePanel title="Brand kit" onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave({ ...f, brandId: f.brandId || null }); }}>
        <Field label="Marketing brand" hint="logos and colour come from it">
          <select value={f.brandId} onChange={e => setF(x => ({ ...x, brandId: e.target.value }))} className={inputCls} style={inputStyle}>
            <option value="">None</option>
            {rules.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Field>
        <Field label="Taglines" hint="one a line"><textarea value={f.taglines} rows={4} onChange={e => setF(x => ({ ...x, taglines: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <label className="flex items-start gap-2 text-sm text-white"><input type="checkbox" className="mt-1" checked={f.psgLine} onChange={e => setF(x => ({ ...x, psgLine: e.target.checked }))} /> Carries &ldquo;A Production Solutions Group product&rdquo;</label>
        <label className="flex items-start gap-2 text-sm text-white"><input type="checkbox" className="mt-1" checked={f.childrensData} onChange={e => setF(x => ({ ...x, childrensData: e.target.checked }))} /> Holds children&rsquo;s data (then it needs a DPIA)</label>
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Save"}</button>
      </form>
    </SidePanel>
  );
}
