"use client";

// Group Health & Safety overview (build plan stage 1, board 1 of the mock-ups, 10 Dec 2026): the five
// counts, each company's line, Needs you, the 5 × 5 heat map of risk after controls and what's coming up.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { alertDialog } from "@/components/Dialogs";
import HsHeader from "./HsHeader";
import { BAND_COLOUR, BAND_LABEL, BAND_MEANS, CHECK_DAYS, INCIDENT_DAYS, TICKET_DAYS, bandOf, firstScoreAbove, type Band } from "@/lib/hsCore";
import type { CompanyCounts, HsOverview } from "@/lib/hsOverview";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const TONE = {
  good: { background: "#123B2C", color: "#7FE0A8" },
  warn: { background: "#2A2410", color: "#F2C46B" },
  bad: { background: "#3A1820", color: "#FFB4A8" },
  none: { background: "transparent", color: "var(--psg-muted)" },
};

function Tile({ label, value, sub, alert }: { label: string; value: string | number; sub: string; alert?: boolean }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={{ ...card, ...(alert ? { borderColor: "rgba(248,113,113,0.6)" } : {}) }} aria-label={label}>
      <div className="text-[11px] uppercase tracking-wider" style={muted}>{label}</div>
      <div className="text-2xl font-semibold tabular-nums text-white mt-1">{value}</div>
      <div className="text-xs" style={muted}>{sub}</div>
    </section>
  );
}

function Panel({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={card} aria-label={title}>
      <h2 className="text-base font-bold text-white m-0 mb-1">{title}</h2>
      {note && <p className="text-xs m-0 mb-2" style={muted}>{note}</p>}
      {children}
    </section>
  );
}

function Badge({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) {
  return <span className="text-xs font-bold px-2.5 py-0.5 whitespace-nowrap" style={TONE[tone]}>{children}</span>;
}

/** A company's risk assessments as a badge: to write, out of date, or all in date. */
function raBadge(k: CompanyCounts) {
  if (k.ras.toWrite) return <Badge tone={k.ras.toWrite > 2 ? "bad" : "warn"}>{k.ras.toWrite} to write</Badge>;
  if (k.ras.total === 0) return <Badge tone="none">None yet</Badge>;
  if (k.ras.inDate < k.ras.total) return <Badge tone="warn">{k.ras.total - k.ras.inDate} out of date</Badge>;
  return <Badge tone="good">All in date</Badge>;
}
function checkBadge(k: CompanyCounts) {
  if (k.checks.failed) return <Badge tone="bad">{k.checks.failed} failed</Badge>;
  if (k.checks.overdue) return <Badge tone="bad">{k.checks.overdue} overdue</Badge>;
  if (k.checks.due) return <Badge tone="warn">{k.checks.due} due</Badge>;
  return <Badge tone="good">In date</Badge>;
}

const SEVERITY = ["Insignificant", "Minor", "Moderate", "Major", "Catastrophic"];
const LIKELIHOOD = ["Very unlikely", "Unlikely", "Fairly likely", "Likely", "Very likely"];

export default function HsOverviewView({ data: d }: { data: HsOverview }) {
  const router = useRouter();
  const t = d.totals;
  const q = d.company ? `?company=${d.company}` : "";
  const shown = d.company ? d.companies.filter(c => c.code === d.company) : d.companies;
  const hazards = d.heat.flat().reduce((a, b) => a + b, 0);
  const bandsUsed: Band[] = ["low", "medium", "high", "very_high"];

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <HsHeader on="/health-safety" company={d.company} companies={d.companies} />

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <Tile label="Risk assessments" value={`${t.ras.inDate} of ${t.ras.total}`} sub={`in date${t.ras.toWrite ? ` · ${t.ras.toWrite} still to write` : ""}`} alert={t.ras.inDate < t.ras.total} />
        <Tile label="Actions open" value={t.actions.open} sub={t.actions.overdue ? `${t.actions.overdue} overdue` : "None overdue"} alert={t.actions.overdue > 0} />
        <Tile label={`Incidents (${INCIDENT_DAYS} days)`} value={t.incidents.total} sub={`${plural(t.incidents.nearMisses, "near miss", "near misses")} · ${t.incidents.riddor} RIDDOR`} />
        <Tile label="Tickets expiring" value={t.tickets} sub={`in the next ${TICKET_DAYS} days`} />
        <Tile label="Checks due" value={t.checks.due + t.checks.overdue + t.checks.failed} sub={t.checks.overdue || t.checks.failed ? `${t.checks.overdue + t.checks.failed} overdue or failed` : `in the next ${CHECK_DAYS} days`} alert={t.checks.overdue + t.checks.failed > 0} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-start">
        <Panel title="By company">
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="text-left text-[11px]" style={muted}>
                  <th className="font-bold py-1.5 pr-3">Company</th>
                  <th className="font-bold py-1.5 pr-3">RAs in date</th>
                  <th className="py-1.5 pr-3"><span className="sr-only">Risk assessments status</span></th>
                  <th className="font-bold py-1.5 pr-3">Incidents</th>
                  <th className="font-bold py-1.5">Checks</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(c => {
                  const k = d.byCompany[c.code];
                  return (
                    <tr key={c.code} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                      <td className="py-2 pr-3"><Link href={`/health-safety?company=${c.code}`} className="font-bold text-white hover:underline">{c.name}</Link>{!c.entityId && !c.productions && <span className="block text-[11px]" style={muted}>No Hub company linked yet</span>}</td>
                      <td className="py-2 pr-3 tabular-nums text-white">{k.ras.inDate} of {k.ras.total}</td>
                      <td className="py-2 pr-3">{raBadge(k)}</td>
                      <td className="py-2 pr-3 tabular-nums text-white">{k.incidents.total}</td>
                      <td className="py-2">{checkBadge(k)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Needs you">
          {d.needs.length === 0 ? <p className="text-sm m-0 py-4" style={muted}>Nothing needs you right now.</p> : (
            <ul className="m-0 p-0 list-none">
              {d.needs.map((n, i) => (
                <li key={i} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                  <Link href={n.href} className="flex justify-between gap-3 py-2 text-sm no-underline hover:bg-white/5">
                    <span style={muted}>{n.what}</span>
                    <strong className="text-right" style={{ color: n.tone === "red" ? "#FFB4A8" : "#F2C46B" }}>{n.detail}</strong>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Panel title="Where the risk sits now" note="Hazards across all risk assessments, after precautions. Likelihood up, severity across.">
          <table className="w-full border-separate" style={{ borderSpacing: 4 }} aria-describedby="hs-heat-note">
            <caption className="sr-only">Hazards after precautions, by likelihood and severity</caption>
            <tbody>
              {[5, 4, 3, 2, 1].map(l => (
                <tr key={l}>
                  <th scope="row" className="text-[11px] font-normal w-5 text-left" style={muted} title={LIKELIHOOD[l - 1]}>{l}</th>
                  {[1, 2, 3, 4, 5].map(s => {
                    const n = d.heat[l - 1][s - 1], b = bandOf(l * s, d.bands);
                    return <td key={s} className="h-10 text-center font-extrabold" style={{ background: BAND_COLOUR[b].bg, color: BAND_COLOUR[b].fg }}
                      aria-label={`Likelihood ${l} (${LIKELIHOOD[l - 1]}), severity ${s} (${SEVERITY[s - 1]}), score ${l * s}: ${plural(n, "hazard")}`}>{n || ""}</td>;
                  })}
                </tr>
              ))}
              <tr>
                <td />
                {[1, 2, 3, 4, 5].map(s => <th key={s} scope="col" className="text-[11px] font-normal" style={muted} title={SEVERITY[s - 1]}>{s}</th>)}
              </tr>
            </tbody>
          </table>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px]" style={muted}>
            {bandsUsed.filter(b => b !== "very_high").map(b => (
              <span key={b} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="inline-block w-3 h-3" style={{ background: BAND_COLOUR[b].bg }} />
                {BAND_LABEL[b]} {b === "low" ? `1–${d.bands.lowMax}` : b === "medium" ? `${firstScoreAbove(d.bands.lowMax)}–${d.bands.mediumMax}` : `${firstScoreAbove(d.bands.mediumMax)}–25`}: {BAND_MEANS[b].toLowerCase()}
              </span>
            ))}
          </div>
          <p id="hs-heat-note" className="text-xs m-0 mt-2" style={{ color: d.highAfter.length ? "#F2C46B" : "var(--psg-muted)" }}>
            {hazards === 0 ? "No risk assessments in the register yet: they come in with the register (stage 3)."
              : d.highAfter.length === 0 ? `${plural(hazards, "hazard")}; none still HIGH after precautions.`
              : `${plural(d.highAfter.length, "hazard")} still HIGH after precautions: ${d.highAfter.slice(0, 2).map(h => `${h.hazard} (L${h.likelihood} × S${h.severity} = ${h.likelihood * h.severity})`).join("; ")}.`}
          </p>
        </Panel>

        <Panel title="Coming up">
          {d.coming.length === 0 ? <p className="text-sm m-0 py-4" style={muted}>Nothing due in the next two months.</p> : (
            <table className="w-full text-sm border-collapse">
              <thead><tr className="text-left text-[11px]" style={muted}><th className="font-bold py-1.5 pr-3">When</th><th className="font-bold py-1.5 pr-3">What</th><th className="font-bold py-1.5">Where</th></tr></thead>
              <tbody>
                {d.coming.map((c, i) => (
                  <tr key={i} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                    <td className="py-2 pr-3 whitespace-nowrap text-white">{day(c.at)}</td>
                    <td className="py-2 pr-3"><Link href={c.href} className="text-white hover:underline">{c.what}</Link></td>
                    <td className="py-2" style={muted}>{c.where}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      {d.entities && <CompanyLinks data={d} onSaved={() => router.refresh()} />}
      <p className="text-xs m-0" style={muted}>Counts come from what the Hub already holds: show and workshop incident reports, TWS equipment checks and inductions, rental kit inspections and crew tickets. <Link href={`/health-safety/incidents${q}`} className="text-blue-300 hover:underline">See incidents and actions</Link>.</p>
    </div>
  );
}

/** Admins: which Hub company counts towards each H&S company. */
function CompanyLinks({ data: d, onSaved }: { data: HsOverview; onSaved: () => void }) {
  const [links, setLinks] = useState(() => Object.fromEntries(d.companies.map(c => [c.id, c.entityId == null ? "" : String(c.entityId)])));
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    const res = await fetch("/api/hs/companies", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ links: Object.entries(links).map(([id, entityId]) => ({ id: Number(id), entityId: entityId || null })) }) });
    setSaving(false);
    if (!res.ok) return alertDialog((await res.json().catch(() => null))?.error ?? "Couldn't save the links");
    onSaved();
  }
  return (
    <details className="rounded-xl border px-4 py-3" style={card}>
      <summary className="text-sm font-bold text-white cursor-pointer">Which Hub company counts towards each (admins)</summary>
      <p className="text-xs mt-2" style={muted}>A company&apos;s incidents, equipment checks and tickets count towards the H&amp;S company it&apos;s linked to. PSG productions and events also takes every show&apos;s incidents.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {d.companies.map(c => (
          <label key={c.id} className="flex flex-col gap-1 text-xs" style={muted}>
            <span><strong className="text-white">{c.code}</strong> · {c.name}</span>
            <select value={links[c.id]} onChange={e => setLinks({ ...links, [c.id]: e.target.value })} className="text-sm rounded px-2 py-1.5 border" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" }}>
              <option value="">Not linked</option>
              {d.entities!.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </label>
        ))}
      </div>
      <button type="button" onClick={save} disabled={saving} className="mt-3 text-sm font-bold px-3 py-1.5" style={{ background: "#C9D2F0", color: "#000C3B" }}>{saving ? "Saving…" : "Save links"}</button>
    </details>
  );
}
