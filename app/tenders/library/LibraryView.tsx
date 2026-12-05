"use client";

// The tenders library (build brief, screen 6, stage 2): answers, case studies, policies and
// certificates (from the compliance register), each company's profile, and bid CVs. Write it once,
// reuse it in every bid.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileUp, Plus } from "lucide-react";
import { Button, Chip, EmptyState } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { FileDrop } from "@/components/FileDrop";
import { CATEGORY_LABEL, STATUS_LABEL, type ComplianceStatus } from "@/lib/complianceCore";
import { ANSWER_STATUS_LABEL, LIBRARY_TABS, REVIEW_MONTHS_DEFAULT, TOPICS, TOPIC_LABEL, wordCount, type AnswerStatus } from "@/lib/tenderLibraryCore";
import { BID_ACCENT, Field, inp } from "../tenderUi";

type Person = { id: number; name: string };
type Answer = { id: number; title: string; topic: string; text: string; ownerId: number | null; owner: Person | null; reviewedAt: string | null; reviewMonths: number; timesUsed: number; avgScore: number | null; status: AnswerStatus; reviewDue: string | null };
type Case = {
  id: number; title: string; client: string | null; venue: string | null; startDate: string | null; endDate: string | null; audience: number | null; sectors: string | null;
  whatWeDid: string | null; results: string | null; productionId: number | null; jobId: number | null; opportunityId: number | null; okToName: boolean;
  production: { id: number; name: string } | null; job: { id: number; number: string; title: string } | null; opportunity: { id: number; title: string } | null;
  photos: { id: number; name: string; kind: string; mime: string }[];
};
type Deal = {
  id: number; title: string; type: string; closeDate: string | null; client: string | null; clientType: string | null; venue: string | null;
  startDate: string | null; endDate: string | null; productionId: number | null; jobId: number | null; summary: string | null; used: boolean;
};
type Policy = { id: number; category: string; name: string; issuer: string | null; cover: string | null; expiresAt: string | null; reviewAt: string | null; version: string | null; entity: { name: string; shortName: string | null } | null; documents: number; status: ComplianceStatus };
type Turnover = { year: number; amount: number };
type Profile = { entityId: number; entityName: string; shortName: string | null; saved: boolean; profile: Record<string, unknown> & { turnover: Turnover[] } };
type Cv = { id: number; name: string; role: string | null; userId: number | null; user: Person | null; summary: string | null; experience: string | null; qualifications: string | null; reviewedAt: string | null; fileName: string | null; updatedAt: string };
export type LibraryPageData = {
  answers: Answer[]; cases: Case[]; policies: Policy[]; profiles: Profile[]; cvs: Cv[];
  staff: Person[]; productions: { id: number; name: string; startDate: string | null }[]; jobs: { id: number; number: string; title: string }[];
  deals: Deal[];
};

const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : null);
const dayInput = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");
const muted = { color: "var(--nl-text-muted)" } as const;
const area: React.CSSProperties = { ...inp, minHeight: 90, resize: "vertical", lineHeight: 1.5 };

const OFFLINE = "Couldn't reach the Hub. Check your connection and try again.";

/** Send a change; the server answers with the whole library. Returns an error message or null. */
async function send(url: string, method: string, body: unknown, onData: (d: LibraryPageData) => void): Promise<string | null> {
  // A network failure comes back as a message too, so callers' busy flags always reset.
  let res: Response;
  try {
    res = await fetch(url, body instanceof FormData ? { method, body } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return OFFLINE;
  }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return d.error ?? "That didn't save";
  onData(d.library ?? d);
  return null;
}

export default function LibraryView({ initial }: { initial: LibraryPageData }) {
  const [data, setData] = useState(initial);
  const q = useSearchParams();
  const tab = LIBRARY_TABS.some(t => t.key === q?.get("tab")) ? (q!.get("tab") as string) : "answers";
  const counts: Record<string, number | null> = { answers: data.answers.length, cases: data.cases.length, policies: data.policies.length, profile: null, cvs: data.cvs.length };
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const addLabel = tab === "answers" ? "New answer" : tab === "cases" ? "New case study" : tab === "cvs" ? "New CV" : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <h1 className="m-0" style={{ fontSize: 28, fontWeight: 800 }}>{LIBRARY_TABS.find(t => t.key === tab)!.label}</h1>
          <p className="m-0 text-sm" style={muted}>Write it once, reuse it in every bid. Each answer has an owner and a review date.</p>
        </div>
        {addLabel && (
          <div className="ml-auto flex flex-wrap gap-2">
            {tab === "answers" && <Button kind="outline" icon={FileUp} onClick={() => setImporting(true)}>Import from an old bid</Button>}
            <Button icon={Plus} onClick={() => setAdding(true)}>{addLabel}</Button>
          </div>
        )}
      </div>

      <nav aria-label="Library" className="flex flex-wrap gap-1" style={{ borderBottom: "1px solid var(--nl-border)" }}>
        {LIBRARY_TABS.map(t => (
          <Link key={t.key} href={`/tenders/library?tab=${t.key}`} aria-current={t.key === tab ? "page" : undefined} className="nl-focus text-sm"
            style={{ padding: "10px 14px", fontWeight: 600, textDecoration: "none", color: t.key === tab ? "var(--nl-text)" : "var(--nl-text-muted)", borderBottom: `3px solid ${t.key === tab ? BID_ACCENT : "transparent"}`, marginBottom: -1 }}>
            {t.key === "answers" ? "Answers" : t.label}{counts[t.key] != null && <span style={muted}> {counts[t.key]}</span>}
          </Link>
        ))}
      </nav>

      {tab === "answers" && <Answers data={data} setData={setData} adding={adding} setAdding={setAdding} />}
      {tab === "cases" && <Cases data={data} setData={setData} adding={adding} setAdding={setAdding} />}
      {tab === "policies" && <Policies data={data} />}
      {tab === "profile" && <Profiles data={data} setData={setData} />}
      {tab === "cvs" && <Cvs data={data} setData={setData} adding={adding} setAdding={setAdding} />}
      {importing && <ImportModal onClose={() => setImporting(false)} setData={setData} />}
    </div>
  );
}

type TabProps = { data: LibraryPageData; setData: (d: LibraryPageData) => void; adding: boolean; setAdding: (b: boolean) => void };

// ── Answers ───────────────────────────────────────────────────────────────────

function Answers({ data, setData, adding, setAdding }: TabProps) {
  const [search, setSearch] = useState("");
  const [topic, setTopic] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<Answer | null>(null);
  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return data.answers.filter(a => (!topic || a.topic === topic) && (!status || a.status === status) && (!s || `${a.title} ${a.text}`.toLowerCase().includes(s)));
  }, [data.answers, search, topic, status]);
  const keyPolicies = data.policies.filter(p => p.category === "insurance" || p.category === "policy" || p.category === "accreditation").slice(0, 6);

  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", alignItems: "start" }}>
      <section className="nl-panel flex flex-col gap-3 p-4 min-w-0" style={{ gridColumn: "span 2" }} aria-label="Answers">
        <div className="flex flex-wrap gap-2">
          <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search answers…" aria-label="Search answers" style={{ ...inp, flex: "1 1 220px", width: "auto" }} />
          <select value={topic} onChange={e => setTopic(e.target.value)} aria-label="Topic" style={{ ...inp, width: "auto" }}>
            <option value="">All topics</option>
            {TOPICS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status" style={{ ...inp, width: "auto" }}>
            <option value="">Any status</option>
            <option value="current">Current</option>
            <option value="review">Review due</option>
          </select>
        </div>
        {shown.length === 0 ? (
          <EmptyState title={data.answers.length ? "Nothing matches" : "No answers yet"} line={data.answers.length ? "Try another search or filter." : "Add the answers you give in most bids: approach, health and safety, sustainability, social value, EDI."} />
        ) : (
          <div className="flex flex-col">
            {shown.map(a => (
              <button key={a.id} type="button" onClick={() => setOpen(a)} className="nl-row nl-focus grid items-center gap-3 py-2.5 text-left"
                style={{ gridTemplateColumns: "minmax(0, 2fr) auto auto auto auto", borderBottom: "1px solid var(--nl-border)", background: "transparent", color: "var(--nl-text)", cursor: "pointer" }}>
                <span className="font-bold text-sm min-w-0">{a.title}</span>
                <span className="nl-chip">{TOPIC_LABEL[a.topic] ?? a.topic}</span>
                <span className="text-xs" style={muted}>{a.reviewedAt ? `Reviewed ${day(a.reviewedAt)}` : "Not reviewed"}</span>
                <span className="text-xs" style={muted}>{a.timesUsed} {a.timesUsed === 1 ? "bid" : "bids"}{a.avgScore != null ? ` · avg ${a.avgScore}%` : ""}</span>
                <Chip tone={a.status === "current" ? "good" : "warn"}>{ANSWER_STATUS_LABEL[a.status]}</Chip>
              </button>
            ))}
          </div>
        )}
      </section>

      <div className="flex flex-col gap-4 min-w-0">
        <section className="nl-panel flex flex-col gap-2 p-4" aria-label="Policies and certificates">
          <h2 className="m-0 text-base font-bold">Policies and certificates</h2>
          {keyPolicies.length === 0 && <span className="text-sm" style={muted}>Nothing in the compliance register yet.</span>}
          {keyPolicies.map(p => (
            <div key={p.id} className="flex items-center gap-3 py-1.5" style={{ borderTop: "1px solid var(--nl-border)" }}>
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-bold">{p.name}</span>
                <span className="text-xs" style={muted}>{p.expiresAt ? `Expires ${day(p.expiresAt)}` : p.reviewAt ? `Review ${day(p.reviewAt)}` : "No date"}</span>
              </div>
              <span className="ml-auto"><Chip tone={p.status === "valid" ? "good" : p.status === "expired" ? "bad" : "warn"}>{STATUS_LABEL[p.status]}</Chip></span>
            </div>
          ))}
          <Link href="/tenders/library?tab=policies" className="text-xs font-semibold nl-focus" style={{ color: BID_ACCENT }}>All policies and certificates →</Link>
        </section>
        <section className="nl-panel flex flex-col gap-2 p-4" aria-label="Learns from results">
          <h2 className="m-0 text-base font-bold">Learns from results</h2>
          <p className="m-0 text-sm" style={muted}>When a bid is won or lost, the buyer&apos;s scores and feedback are stored against each answer used, so the best-scoring version rises to the top.</p>
          <Link href="/tenders/results?tab=feedback" className="text-sm underline" style={{ color: "var(--nl-text)" }}>Library answers by score →</Link>
        </section>
      </div>

      {(open || adding) && <AnswerForm a={open} staff={data.staff} onClose={() => { setOpen(null); setAdding(false); }} setData={setData} />}
    </div>
  );
}

function AnswerForm({ a, staff, onClose, setData }: { a: Answer | null; staff: Person[]; onClose: () => void; setData: (d: LibraryPageData) => void }) {
  const [f, setF] = useState({ title: a?.title ?? "", topic: a?.topic ?? "approach", ownerId: a?.ownerId ? String(a.ownerId) : "", reviewMonths: String(a?.reviewMonths ?? REVIEW_MONTHS_DEFAULT), text: a?.text ?? "", reviewed: false });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = { title: f.title, topic: f.topic, ownerId: f.ownerId, reviewMonths: Number(f.reviewMonths), text: f.text, reviewed: f.reviewed };
    const e2 = await send(a ? `/api/tenders/library/answers/${a.id}` : "/api/tenders/library/answers", a ? "PATCH" : "POST", body, setData);
    setBusy(false);
    if (e2) return setErr(e2);
    onClose();
  }
  async function archive() {
    if (!a || !(await confirmDialog(`Take "${a.title}" out of the library? It's archived, not deleted.`, { confirmLabel: "Archive" }))) return;
    const e2 = await send(`/api/tenders/library/answers/${a.id}`, "PATCH", { archived: true }, setData);
    if (e2) return alertDialog(e2);
    onClose();
  }
  return (
    <Modal title={a ? "Library answer" : "New library answer"} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title" wide><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} style={inp} required /></Field>
          <Field label="Topic">
            <select value={f.topic} onChange={e => setF({ ...f, topic: e.target.value })} style={inp}>{TOPICS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
          <Field label="Owner">
            <select value={f.ownerId} onChange={e => setF({ ...f, ownerId: e.target.value })} style={inp}><option value="">{a ? "Nobody" : "Me"}</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </Field>
          <Field label="Review every (months)"><input type="number" min={1} max={36} value={f.reviewMonths} onChange={e => setF({ ...f, reviewMonths: e.target.value })} style={inp} /></Field>
          {a && <div className="flex flex-col gap-1 justify-end text-xs" style={muted}>{a.reviewedAt ? `Last reviewed ${day(a.reviewedAt)}` : "Never reviewed"}{a.reviewDue && ` · next by ${day(a.reviewDue)}`}</div>}
        </div>
        <Field label="Answer">
          <textarea value={f.text} onChange={e => setF({ ...f, text: e.target.value })} style={{ ...area, minHeight: 220 }} />
        </Field>
        <span className="text-xs" style={muted}>{wordCount(f.text)} words · leave [square brackets] for anything that changes per bid</span>
        {a && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.reviewed} onChange={e => setF({ ...f, reviewed: e.target.checked })} /> I&apos;ve reviewed it: still true today
          </label>
        )}
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "var(--nl-bad)" }}>{err}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="nl-btn nl-btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>Cancel</button>
          {a && <button type="button" className="nl-btn nl-btn-outline ml-auto" onClick={archive}>Archive</button>}
        </div>
      </form>
    </Modal>
  );
}

// ── Case studies ──────────────────────────────────────────────────────────────

const sectorsOf = (c: { sectors: string | null }) => (c.sectors ?? "").split(", ").filter(Boolean);

function Cases({ data, setData, adding, setAdding }: TabProps) {
  const [open, setOpen] = useState<Case | null>(null);
  const [sector, setSector] = useState<string | null>(null);
  const current = open ? data.cases.find(c => c.id === open.id) ?? null : null;
  // Every sector tag in use, most used first: click one to see its case studies, photos and documents
  const tags = [...data.cases.flatMap(sectorsOf).reduce((m, t) => m.set(t, (m.get(t) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown = sector ? data.cases.filter(c => sectorsOf(c).includes(sector)) : data.cases;
  return (
    <>
      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by sector">
          <span className="nl-caps mr-1">Sector</span>
          <button type="button" className={`nl-chip nl-focus${sector === null ? " nl-chip-good" : ""}`} aria-pressed={sector === null} onClick={() => setSector(null)} style={{ cursor: "pointer" }}>All {data.cases.length}</button>
          {tags.map(([t, n]) => <button key={t} type="button" className={`nl-chip nl-focus${sector === t ? " nl-chip-good" : ""}`} aria-pressed={sector === t} onClick={() => setSector(sector === t ? null : t)} style={{ cursor: "pointer" }}>{t} {n}</button>)}
        </div>
      )}
      {data.cases.length === 0 ? (
        <div className="nl-panel"><EmptyState title="No case studies yet" line="Add 3 or 4 past events you'd point a buyer to, with photos. Link each to its production or job." /></div>
      ) : (
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))" }}>
          {shown.map(c => (
            <button key={c.id} type="button" onClick={() => setOpen(c)} className="nl-panel nl-focus flex flex-col gap-2 p-0 text-left overflow-hidden" style={{ color: "var(--nl-text)", cursor: "pointer" }}>
              {c.photos.find(p => p.kind === "photo")
                // eslint-disable-next-line @next/next/no-img-element -- our own uploads
                ? <img src={`/api/tenders/library/photos/${c.photos.find(p => p.kind === "photo")!.id}`} alt="" style={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", maxWidth: "100%" }} />
                : <span style={{ width: "100%", aspectRatio: "16 / 9", background: "var(--nl-bg)", display: "block" }} />}
              <span className="flex flex-col gap-1.5 px-3 pb-3">
                <span className="font-bold text-sm">{c.title}</span>
                <span className="text-xs" style={muted}>{[c.client, c.venue, dateRange(c.startDate, c.endDate), c.audience ? `${c.audience.toLocaleString("en-GB")} audience` : null].filter(Boolean).join(" · ") || "No details yet"}</span>
                <span className="flex flex-wrap gap-1.5">
                  {!c.okToName && <Chip tone="warn">Not cleared to name</Chip>}
                  {sectorsOf(c).map(s => <span key={s} className="nl-chip">{s}</span>)}
                  {c.photos.some(p => p.kind === "document") && <span className="nl-chip">{c.photos.filter(p => p.kind === "document").length} doc{c.photos.filter(p => p.kind === "document").length === 1 ? "" : "s"}</span>}
                  {c.opportunity && <span className="nl-chip">From BD</span>}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      {(current || adding) && <CaseForm c={current} data={data} onClose={() => { setOpen(null); setAdding(false); }} setData={setData} onCreated={id => { setAdding(false); setOpen({ id } as Case); }} />}
    </>
  );
}

function dateRange(a: string | null, b: string | null) {
  if (!a) return null;
  return b && b.slice(0, 10) !== a.slice(0, 10) ? `${day(a)} – ${day(b)}` : day(a);
}

function CaseForm({ c, data, onClose, setData, onCreated }: { c: Case | null; data: LibraryPageData; onClose: () => void; setData: (d: LibraryPageData) => void; onCreated: (id: number) => void }) {
  const [f, setF] = useState({
    title: c?.title ?? "", client: c?.client ?? "", venue: c?.venue ?? "", startDate: dayInput(c?.startDate), endDate: dayInput(c?.endDate), audience: c?.audience != null ? String(c.audience) : "",
    sectors: c?.sectors ?? "", whatWeDid: c?.whatWeDid ?? "", results: c?.results ?? "", productionId: c?.productionId ? String(c.productionId) : "", jobId: c?.jobId ? String(c.jobId) : "",
    opportunityId: c?.opportunityId ? String(c.opportunityId) : "", okToName: c?.okToName ?? false,
  });
  // Start from a won BD deal: its title, client, venue, dates, production or job and a sector guess
  function fromDeal(id: string) {
    const d = data.deals.find(x => String(x.id) === id);
    if (!d) return set("opportunityId", "");
    const tags = [...new Set([d.type, d.clientType].filter((t): t is string => !!t && t !== "other" && t !== "acquisition"))];
    setF(p => ({
      ...p, opportunityId: String(d.id), title: p.title || d.title, client: p.client || (d.client ?? ""), venue: p.venue || (d.venue ?? ""),
      startDate: p.startDate || dayInput(d.startDate ?? d.closeDate), endDate: p.endDate || dayInput(d.endDate),
      productionId: p.productionId || (d.productionId ? String(d.productionId) : ""), jobId: p.jobId || (d.jobId ? String(d.jobId) : ""),
      sectors: p.sectors || tags.join(", "), whatWeDid: p.whatWeDid || (d.summary ?? ""),
    }));
  }
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF(p => ({ ...p, [k]: v }));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    if (c) {
      const e2 = await send(`/api/tenders/library/cases/${c.id}`, "PATCH", f, setData);
      setBusy(false);
      if (e2) return setErr(e2);
      return onClose();
    }
    let res: Response;
    try {
      res = await fetch("/api/tenders/library/cases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    } catch {
      setBusy(false);
      return setErr(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(d.error ?? "That didn't save");
    setData(d.library);
    onCreated(d.id); // stay open so photos can be added
  }
  async function upload(files: File[]) {
    if (!c || !files.length) return;
    setBusy(true);
    const errors: string[] = [];
    for (const file of files) {
      const fd = new FormData();
      fd.append("file", file);
      const e2 = await send(`/api/tenders/library/cases/${c.id}/file`, "POST", fd, setData);
      if (e2) errors.push(`${file.name}: ${e2}`);
    }
    setBusy(false);
    if (errors.length) await alertDialog(errors.join("\n"));
  }
  async function removePhoto(id: number) {
    if (!(await confirmDialog("Remove this file? It can't be brought back.", { confirmLabel: "Remove", danger: true }))) return;
    const e2 = await send(`/api/tenders/library/photos/${id}`, "DELETE", undefined, setData);
    if (e2) await alertDialog(e2);
  }
  async function archive() {
    if (!c || !(await confirmDialog(`Take "${c.title}" out of the library? It's archived, not deleted.`, { confirmLabel: "Archive" }))) return;
    const e2 = await send(`/api/tenders/library/cases/${c.id}`, "PATCH", { archived: true }, setData);
    if (e2) return alertDialog(e2);
    onClose();
  }
  return (
    <Modal title={c ? "Case study" : "New case study"} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3">
        {(!c || f.opportunityId) && data.deals.length > 0 && (
          <Field label={c ? "From the BD deal" : "Start from a won BD deal (optional)"}>
            <select value={f.opportunityId} onChange={e => fromDeal(e.target.value)} style={inp}>
              <option value="">{c ? "None" : "Pick a deal to fill in what BD knows"}</option>
              {data.deals.map(d => <option key={d.id} value={d.id}>{d.title}{d.client ? ` · ${d.client}` : ""}{d.used && String(d.id) !== f.opportunityId ? " (has a case study)" : ""}</option>)}
            </select>
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title" wide><input value={f.title} onChange={e => set("title", e.target.value)} style={inp} required /></Field>
          <Field label="Client"><input value={f.client} onChange={e => set("client", e.target.value)} style={inp} /></Field>
          <Field label="Venue"><input value={f.venue} onChange={e => set("venue", e.target.value)} style={inp} /></Field>
          <Field label="From"><input type="date" value={f.startDate} onChange={e => set("startDate", e.target.value)} style={inp} /></Field>
          <Field label="To"><input type="date" value={f.endDate} onChange={e => set("endDate", e.target.value)} style={inp} /></Field>
          <Field label="Audience size"><input inputMode="numeric" value={f.audience} onChange={e => set("audience", e.target.value.replace(/[^\d]/g, ""))} style={inp} /></Field>
          <Field label="Sectors (comma-separated)"><input value={f.sectors} onChange={e => set("sectors", e.target.value)} placeholder="festival, council, conference" style={inp} /></Field>
          <Field label="Production">
            <select value={f.productionId} onChange={e => set("productionId", e.target.value)} style={inp}><option value="">None</option>{data.productions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </Field>
          <Field label="Job">
            <select value={f.jobId} onChange={e => set("jobId", e.target.value)} style={inp}><option value="">None</option>{data.jobs.map(j => <option key={j.id} value={j.id}>{j.number} · {j.title}</option>)}</select>
          </Field>
        </div>
        <Field label="What we did"><textarea value={f.whatWeDid} onChange={e => set("whatWeDid", e.target.value)} style={area} /></Field>
        <Field label="Results and client quote"><textarea value={f.results} onChange={e => set("results", e.target.value)} style={area} /></Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.okToName} onChange={e => set("okToName", e.target.checked)} /> The client has said we can name them in bids
        </label>
        {c && (
          <FileDrop onFiles={upload} disabled={busy} label="Drop photos or documents here" className="flex flex-col gap-2">
            <span className="nl-caps">Photos</span>
            <div className="flex flex-wrap gap-2">
              {c.photos.filter(p => p.kind === "photo").length === 0 && <span className="text-xs" style={muted}>None yet.</span>}
              {c.photos.filter(p => p.kind === "photo").map(p => (
                <span key={p.id} className="flex flex-col gap-1" style={{ width: 120 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own uploads */}
                  <img src={`/api/tenders/library/photos/${p.id}`} alt={p.name} style={{ width: 120, height: 80, objectFit: "cover" }} />
                  <button type="button" className="text-xs underline text-left nl-focus" style={{ color: "var(--nl-text-muted)", background: "none", border: 0, cursor: "pointer" }} onClick={() => removePhoto(p.id)}>Remove</button>
                </span>
              ))}
            </div>
            <span className="nl-caps">Documents</span>
            <ul className="m-0 flex flex-col gap-1 p-0" style={{ listStyle: "none" }}>
              {c.photos.filter(p => p.kind === "document").length === 0 && <li className="text-xs" style={muted}>None yet: a client&apos;s letter, a site plan, a post-event report (PDF or Word).</li>}
              {c.photos.filter(p => p.kind === "document").map(p => (
                <li key={p.id} className="flex items-center gap-2 text-sm">
                  <a href={`/api/tenders/library/photos/${p.id}`} target="_blank" rel="noopener noreferrer" className="underline min-w-0" style={{ color: "var(--nl-text)", overflowWrap: "anywhere" }}>{p.name}</a>
                  <button type="button" className="text-xs underline nl-focus" style={{ color: "var(--nl-text-muted)", background: "none", border: 0, cursor: "pointer" }} onClick={() => removePhoto(p.id)} aria-label={`Remove ${p.name}`}>Remove</button>
                </li>
              ))}
            </ul>
            <span className="text-xs" style={muted}>They&apos;re tagged with this case study&apos;s sectors. Drag files here, or:</span>
            <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf,.doc,.docx" aria-label="Add photos or documents" onChange={e => { void upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} disabled={busy} />
          </FileDrop>
        )}
        {!c && <span className="text-xs" style={muted}>Add photos and documents once it&apos;s saved.</span>}
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "var(--nl-bad)" }}>{err}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="nl-btn nl-btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>{c ? "Close" : "Cancel"}</button>
          {c && <button type="button" className="nl-btn nl-btn-outline ml-auto" onClick={archive}>Archive</button>}
        </div>
      </form>
    </Modal>
  );
}

// ── Policies and certificates (from the compliance register) ──────────────────

function Policies({ data }: { data: LibraryPageData }) {
  const groups = [...new Set(data.policies.map(p => p.category))];
  const accounts = data.profiles.map(p => ({ name: p.shortName ?? p.entityName, latest: p.profile.turnover[0] ?? null }));
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm" style={muted}>
        These come straight from the <Link href="/compliance" className="underline" style={{ color: "var(--nl-text)" }}>compliance register</Link>: renew or upload a new certificate there and every bid sees it.
        Expired items will block a bid&apos;s checklist.
      </p>
      {groups.length === 0 && <div className="nl-panel"><EmptyState title="The compliance register is empty" line="Add insurances, accreditations and policies in the compliance register." action={<Button href="/compliance" kind="outline">Open the register</Button>} /></div>}
      {groups.map(g => (
        <section key={g} className="nl-panel flex flex-col p-4" aria-label={CATEGORY_LABEL[g] ?? g}>
          <h2 className="nl-caps m-0 pb-2">{CATEGORY_LABEL[g] ?? g}</h2>
          {data.policies.filter(p => p.category === g).map(p => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 py-2" style={{ borderTop: "1px solid var(--nl-border)" }}>
              <div className="flex flex-col min-w-0" style={{ flex: "1 1 240px" }}>
                <span className="text-sm font-bold">{p.name}</span>
                <span className="text-xs" style={muted}>{[p.entity?.shortName ?? p.entity?.name ?? "Whole group", p.issuer, p.cover, p.version].filter(Boolean).join(" · ")}</span>
              </div>
              <span className="text-xs" style={muted}>{p.expiresAt ? `Expires ${day(p.expiresAt)}` : p.reviewAt ? `Review ${day(p.reviewAt)}` : "No date"}</span>
              <span className="text-xs" style={muted}>{p.documents ? `${p.documents} ${p.documents === 1 ? "document" : "documents"}` : "No document"}</span>
              <Chip tone={p.status === "valid" ? "good" : p.status === "expired" ? "bad" : "warn"}>{STATUS_LABEL[p.status]}</Chip>
            </div>
          ))}
        </section>
      ))}
      <section className="nl-panel flex flex-col p-4" aria-label="Accounts">
        <h2 className="nl-caps m-0 pb-2">Accounts and turnover</h2>
        {accounts.map(a => (
          <div key={a.name} className="flex flex-wrap items-center gap-3 py-2" style={{ borderTop: "1px solid var(--nl-border)" }}>
            <span className="text-sm font-bold" style={{ flex: "1 1 200px" }}>{a.name}</span>
            {a.latest ? <span className="text-xs" style={muted}>{a.latest.year}: £{a.latest.amount.toLocaleString("en-GB")}</span> : <Chip tone="warn">Need turnover</Chip>}
          </div>
        ))}
        <Link href="/tenders/library?tab=profile" className="text-xs font-semibold pt-2 nl-focus" style={{ color: BID_ACCENT }}>Typed in on the company profile (until the Sage link) →</Link>
      </section>
    </div>
  );
}

// ── Company profile ───────────────────────────────────────────────────────────

const PROFILE_FIELDS: { k: string; label: string; wide?: boolean; long?: boolean; placeholder?: string }[] = [
  { k: "legalName", label: "Registered name", wide: true },
  { k: "companyNumber", label: "Company number", placeholder: "09876543" },
  { k: "vatNumber", label: "VAT number" },
  { k: "icoNumber", label: "ICO registration", placeholder: "ZA123456" },
  { k: "cdpId", label: "Central Digital Platform ID", placeholder: "Unique identifier" },
  { k: "founded", label: "Founded (year)" },
  { k: "employees", label: "Employees" },
  { k: "website", label: "Website" },
  { k: "email", label: "Bids email" },
  { k: "phone", label: "Phone" },
  { k: "registeredAddress", label: "Registered address", wide: true, long: true },
  { k: "tradingAddress", label: "Trading address (if different)", wide: true, long: true },
  { k: "about", label: "About us (a short paragraph)", wide: true, long: true },
];

function Profiles({ data, setData }: { data: LibraryPageData; setData: (d: LibraryPageData) => void }) {
  const [entityId, setEntityId] = useState(data.profiles[0]?.entityId ?? 0);
  const p = data.profiles.find(x => x.entityId === entityId);
  if (!p) return <div className="nl-panel"><EmptyState title="No companies set up" line="Companies are added in Hub settings." /></div>;
  return (
    <div className="flex flex-col gap-4">
      {data.profiles.length > 1 && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span className="nl-caps">Company</span>
          <select value={entityId} onChange={e => setEntityId(Number(e.target.value))} style={{ ...inp, width: "auto" }}>
            {data.profiles.map(x => <option key={x.entityId} value={x.entityId}>{x.entityName}{x.saved ? "" : " (not filled in yet)"}</option>)}
          </select>
        </label>
      )}
      <ProfileForm key={p.entityId} p={p} setData={setData} />
    </div>
  );
}

function ProfileForm({ p, setData }: { p: Profile; setData: (d: LibraryPageData) => void }) {
  const start = Object.fromEntries(PROFILE_FIELDS.map(x => [x.k, p.profile[x.k] == null ? "" : String(p.profile[x.k])]));
  const thisYear = new Date().getFullYear();
  const startTurnover = [0, 1, 2].map(i => {
    const t = p.profile.turnover[i];
    return { year: String(t?.year ?? thisYear - 1 - i), amount: t ? String(t.amount) : "" };
  });
  const [f, setF] = useState<Record<string, string>>(start);
  const [turnover, setTurnover] = useState(startTurnover);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const e2 = await send(`/api/tenders/library/profile/${p.entityId}`, "PUT", { ...f, turnover: turnover.filter(t => t.amount.trim()) }, setData);
    setBusy(false);
    setMsg(e2 ? { ok: false, text: e2 } : { ok: true, text: "Saved" });
  }
  return (
    <form onSubmit={save} className="nl-panel flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="m-0 text-base font-bold">{p.entityName}</h2>
        {!p.saved && <Chip tone="warn">Not saved yet: filled from Hub settings</Chip>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {PROFILE_FIELDS.map(x => (
          <Field key={x.k} label={x.label} wide={x.wide}>
            {x.long
              ? <textarea value={f[x.k]} onChange={e => setF({ ...f, [x.k]: e.target.value })} style={{ ...area, minHeight: x.k === "about" ? 120 : 70 }} />
              : <input value={f[x.k]} onChange={e => setF({ ...f, [x.k]: e.target.value })} placeholder={x.placeholder} style={inp} />}
          </Field>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <span className="nl-caps">Turnover (until the Sage link: type the figure from the accounts)</span>
        {turnover.map((t, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            <input aria-label="Year" inputMode="numeric" value={t.year} onChange={e => setTurnover(ts => ts.map((x, j) => (j === i ? { ...x, year: e.target.value.replace(/[^\d]/g, "") } : x)))} style={{ ...inp, width: 100 }} />
            <input aria-label={`Turnover for ${t.year}`} inputMode="numeric" placeholder="£" value={t.amount} onChange={e => setTurnover(ts => ts.map((x, j) => (j === i ? { ...x, amount: e.target.value.replace(/[^\d.]/g, "") } : x)))} style={{ ...inp, width: 200 }} />
          </div>
        ))}
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className="m-0 text-sm" style={{ color: msg.ok ? "var(--nl-good)" : "var(--nl-bad)" }}>{msg.text}</p>}
      <div><button type="submit" className="nl-btn nl-btn-primary" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button></div>
    </form>
  );
}

// ── CVs ───────────────────────────────────────────────────────────────────────

function Cvs({ data, setData, adding, setAdding }: TabProps) {
  const [open, setOpen] = useState<number | null>(null);
  const current = open ? data.cvs.find(c => c.id === open) ?? null : null;
  return (
    <>
      {data.cvs.length === 0 ? (
        <div className="nl-panel"><EmptyState title="No CVs yet" line="Add a short bid CV for each person you put forward: role, experience and qualifications, with their CV file." /></div>
      ) : (
        <section className="nl-panel flex flex-col px-4 py-2" aria-label="CVs">
          {data.cvs.map(c => (
            <button key={c.id} type="button" onClick={() => setOpen(c.id)} className="nl-row nl-focus flex flex-wrap items-center gap-3 py-2.5 text-left"
              style={{ borderBottom: "1px solid var(--nl-border)", background: "transparent", color: "var(--nl-text)", cursor: "pointer" }}>
              <span className="flex flex-col min-w-0" style={{ flex: "1 1 220px" }}>
                <span className="font-bold text-sm">{c.name}</span>
                <span className="text-xs" style={muted}>{c.role ?? "No role yet"}{c.user ? " · Hub user" : ""}</span>
              </span>
              <span className="text-xs" style={muted}>{c.reviewedAt ? `Updated ${day(c.reviewedAt)}` : "Not reviewed"}</span>
              {c.fileName ? <span className="nl-chip">CV file</span> : <Chip tone="warn">No file</Chip>}
            </button>
          ))}
        </section>
      )}
      {(current || adding) && <CvForm c={current} staff={data.staff} onClose={() => { setOpen(null); setAdding(false); }} setData={setData} onCreated={id => { setAdding(false); setOpen(id); }} />}
    </>
  );
}

function CvForm({ c, staff, onClose, setData, onCreated }: { c: Cv | null; staff: Person[]; onClose: () => void; setData: (d: LibraryPageData) => void; onCreated: (id: number) => void }) {
  const [f, setF] = useState({ userId: c?.userId ? String(c.userId) : "", name: c?.name ?? "", role: c?.role ?? "", summary: c?.summary ?? "", experience: c?.experience ?? "", qualifications: c?.qualifications ?? "", reviewed: false });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    if (c) {
      const e2 = await send(`/api/tenders/library/cvs/${c.id}`, "PATCH", f, setData);
      setBusy(false);
      if (e2) return setErr(e2);
      return onClose();
    }
    let res: Response;
    try {
      res = await fetch("/api/tenders/library/cvs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    } catch {
      setBusy(false);
      return setErr(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(d.error ?? "That didn't save");
    setData(d.library);
    onCreated(d.id); // stay open so the CV file can be added
  }
  async function upload(file: File | undefined) {
    if (!c || !file) return;
    const fd = new FormData();
    fd.append("file", file);
    setBusy(true);
    const e2 = await send(`/api/tenders/library/cvs/${c.id}/file`, "POST", fd, setData);
    setBusy(false);
    if (e2) await alertDialog(e2);
  }
  async function archive() {
    if (!c || !(await confirmDialog(`Take ${c.name}'s CV out of the library? It's archived, not deleted.`, { confirmLabel: "Archive" }))) return;
    const e2 = await send(`/api/tenders/library/cvs/${c.id}`, "PATCH", { archived: true }, setData);
    if (e2) return alertDialog(e2);
    onClose();
  }
  return (
    <Modal title={c ? "Bid CV" : "New bid CV"} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Hub user (optional)">
            <select value={f.userId} onChange={e => { const u = staff.find(s => String(s.id) === e.target.value); setF({ ...f, userId: e.target.value, name: f.name || u?.name || "" }); }} style={inp}>
              <option value="">Not a Hub user</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Name"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} style={inp} /></Field>
          <Field label="Role in bids" wide><input value={f.role} onChange={e => setF({ ...f, role: e.target.value })} placeholder="e.g. Production manager" style={inp} /></Field>
        </div>
        <Field label="Summary"><textarea value={f.summary} onChange={e => setF({ ...f, summary: e.target.value })} style={area} /></Field>
        <Field label="Relevant experience"><textarea value={f.experience} onChange={e => setF({ ...f, experience: e.target.value })} style={area} /></Field>
        <Field label="Qualifications and cards"><textarea value={f.qualifications} onChange={e => setF({ ...f, qualifications: e.target.value })} placeholder="e.g. IOSH Managing Safely, SIA, first aid" style={area} /></Field>
        {c && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="nl-caps">CV file</span>
            {c.fileName ? <a href={`/api/tenders/library/cvs/${c.id}/file`} className="text-sm underline nl-focus" style={{ color: "var(--nl-text)" }}>{c.fileName}</a> : <span className="text-sm" style={muted}>None yet</span>}
            <input type="file" accept=".pdf,.doc,.docx,application/pdf" aria-label={c.fileName ? "Replace the CV file" : "Add a CV file"} onChange={e => { upload(e.target.files?.[0]); e.target.value = ""; }} disabled={busy} />
          </div>
        )}
        {c && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.reviewed} onChange={e => setF({ ...f, reviewed: e.target.checked })} /> Checked: up to date today</label>}
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "var(--nl-bad)" }}>{err}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="nl-btn nl-btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>{c ? "Close" : "Cancel"}</button>
          {c && <button type="button" className="nl-btn nl-btn-outline ml-auto" onClick={archive}>Archive</button>}
        </div>
      </form>
    </Modal>
  );
}

// ── Import from an old bid ────────────────────────────────────────────────────
// AI splits a past submission into answers (in the background); nothing reaches the library until
// someone ticks what to keep. The list waits on the server, so closing the box doesn't lose it.

type Found = { title: string; topic: string; text: string; keep: boolean; open: boolean };
type ImportResult = { at: string; ok: true; source: string; answers: { title: string; topic: string; text: string }[] } | { at: string; ok: false; source: string; error: string };

function ImportModal({ onClose, setData }: { onClose: () => void; setData: (d: LibraryPageData) => void }) {
  const [state, setState] = useState<{ running: boolean; result: ImportResult | null } | null>(null);
  const [found, setFound] = useState<Found[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => fetch("/api/tenders/library/import").then(r => (r.ok ? r.json() : null)).catch(() => null).then(d => {
    if (!d) return setErr("Couldn't check the import");
    setState(d);
    if (d.result?.ok) setFound(d.result.answers.map((a: Found) => ({ ...a, keep: true, open: false })));
  }), []);
  useEffect(() => {
    let alive = true;
    fetch("/api/tenders/library/import").then(r => (r.ok ? r.json() : null)).catch(() => null).then(d => {
      if (!alive) return;
      if (!d) return setErr("Couldn't check the import");
      setState(d);
      if (d.result?.ok) setFound(d.result.answers.map((a: Found) => ({ ...a, keep: true, open: false })));
    });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!state?.running) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [state?.running, load]);

  async function upload(file: File) {
    setErr(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/tenders/library/import", { method: "POST", body: fd });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setErr(d.error ?? "Couldn't send that file");
    setState({ running: true, result: null });
  }
  async function clear() {
    await fetch("/api/tenders/library/import", { method: "DELETE" });
    setFound([]);
    setState({ running: false, result: null });
  }
  async function keep() {
    const chosen = found.filter(f => f.keep && f.title.trim() && f.text.trim());
    setSaving(true);
    let failed = 0;
    for (const f of chosen) {
      const e = await send("/api/tenders/library/answers", "POST", { title: f.title, topic: f.topic, text: f.text }, setData);
      if (e) failed++;
    }
    setSaving(false);
    if (failed) return setErr(`${chosen.length - failed} added; ${failed} didn't save. Check their titles and try again.`);
    await clear();
    onClose();
  }
  const set = (i: number, p: Partial<Found>) => setFound(list => list.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const kept = found.filter(f => f.keep).length;
  const r = state?.result;

  return (
    <Modal title="Import from an old bid" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {!state ? <p className="text-sm m-0" style={muted}>Loading…</p>
          : state.running ? <p role="status" className="text-sm m-0">Reading the old bid and splitting it into answers. This takes a minute or two; you can close this box and come back.</p>
          : r?.ok ? (
            <>
              <p className="text-sm m-0" style={muted}>Found {r.answers.length} {r.answers.length === 1 ? "answer" : "answers"} in {r.source}. Our wording is kept as it was; anything specific to that bid is now a [placeholder]. Tick what to keep, and tidy titles and topics.</p>
              {found.map((f, i) => (
                <div key={i} className="flex flex-col gap-2 py-2" style={{ borderTop: "1px solid var(--nl-border)" }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="checkbox" checked={f.keep} onChange={e => set(i, { keep: e.target.checked })} aria-label={`Keep ${f.title}`} />
                    <input value={f.title} onChange={e => set(i, { title: e.target.value })} aria-label="Title" style={{ ...inp, flex: "1 1 220px", minHeight: 36 }} />
                    <select value={f.topic} onChange={e => set(i, { topic: e.target.value })} aria-label="Topic" style={{ ...inp, flex: "0 1 200px", minHeight: 36 }}>
                      {TOPICS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </div>
                  <span className="flex gap-3 text-xs" style={muted}>
                    {wordCount(f.text)} words
                    <button type="button" className="underline nl-focus" style={{ ...muted, background: "none", border: 0, cursor: "pointer", padding: 0 }} onClick={() => set(i, { open: !f.open })}>{f.open ? "Hide the text" : "Show and edit the text"}</button>
                  </span>
                  {f.open && <textarea value={f.text} onChange={e => set(i, { text: e.target.value })} aria-label={`Text of ${f.title}`} style={{ ...area, minHeight: 200 }} />}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="nl-btn nl-btn-primary" disabled={!kept || saving} onClick={keep}>{saving ? "Adding…" : `Add ${kept} to the library`}</button>
                <button type="button" className="nl-btn nl-btn-outline" disabled={saving} onClick={async () => { if (await confirmDialog("Throw this list away? Nothing from it has been added to the library.", { confirmLabel: "Throw it away" })) await clear(); }}>Start again</button>
              </div>
            </>
          ) : (
            <>
              {r && !r.ok && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{r.source}: {r.error}</p>}
              <p className="text-sm m-0" style={muted}>Upload a bid we&apos;ve sent before (PDF or Word). AI splits it into answers, one per question we answered, for you to check before anything&apos;s added.</p>
              <FileDrop onFiles={fs => void upload(fs[0])} label="Drop the old bid to read it">
                <div className="flex flex-col gap-2 p-4" style={{ border: "2px dashed var(--nl-border)" }}>
                  <span className="text-sm">Drag the old bid here, or choose it:</span>
                  <input type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" aria-label="The old bid"
                    onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
                </div>
              </FileDrop>
            </>
          )}
        {err && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{err}</p>}
      </div>
    </Modal>
  );
}
