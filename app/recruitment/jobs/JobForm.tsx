"use client";

// Recruitment job form (build plan stage 1, board 2 "The job", 10 Dec 2026): the job's details and its
// advert, which can start from a template. Used for a new job and to change one.
import { useState } from "react";
import { DEFAULT_STAGES, PRIORITIES, PRIORITY_LABEL } from "@/lib/recruitmentCore";
import type { RecJobFormData } from "@/lib/recruitment";
import { confirmDialog } from "@/components/Dialogs";
import { Btn, Panel, dateInput, field, fieldStyle, muted } from "../recUi";

export type JobDraft = {
  company: string; title: string; team: string; location: string; employmentType: string; salary: string; hours: string;
  hiringManagerId: string; fillBy: string; numberToHire: string; priority: string; closingDate: string; advert: string; budgeted: "" | "yes" | "no";
};

export const blankJob = (company: string, me: number | null): JobDraft => ({
  company, title: "", team: "", location: company === "TWS" ? "The Workshop Stoke, Stoke-on-Trent" : "", employmentType: "Full time, permanent", salary: "", hours: "",
  hiringManagerId: me ? String(me) : "", fillBy: "", numberToHire: "1", priority: "normal", closingDate: "", advert: "", budgeted: "",
});

export function jobBody(f: JobDraft) {
  return {
    company: f.company, title: f.title, team: f.team, location: f.location, employmentType: f.employmentType, salary: f.salary, hours: f.hours,
    hiringManagerId: f.hiringManagerId || null, fillBy: f.fillBy || null, numberToHire: Number(f.numberToHire), priority: f.priority,
    closingDate: f.closingDate || null, advert: f.advert, budgeted: f.budgeted === "" ? null : f.budgeted === "yes",
  };
}

export const draftFrom = (j: { code: string; title: string; team: string | null; location: string | null; employmentType: string | null; salary: string | null; hours: string | null; hiringManagerId: number | null; fillBy: string | null; numberToHire: number; priority: string; closingDate: string | null; advert: string | null; budgeted: boolean | null }): JobDraft => ({
  company: j.code, title: j.title, team: j.team ?? "", location: j.location ?? "", employmentType: j.employmentType ?? "", salary: j.salary ?? "", hours: j.hours ?? "",
  hiringManagerId: j.hiringManagerId ? String(j.hiringManagerId) : "", fillBy: dateInput(j.fillBy), numberToHire: String(j.numberToHire), priority: j.priority,
  closingDate: dateInput(j.closingDate), advert: j.advert ?? "", budgeted: j.budgeted == null ? "" : j.budgeted ? "yes" : "no",
});

// Outside the form so inputs keep their focus while typing
function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-xs" style={muted}>{label}<div className="mt-1">{children}</div></label>;
}

export default function JobForm({ form: data, value: f, onChange, locked, lockCompany }: { form: RecJobFormData; value: JobDraft; onChange: (f: JobDraft) => void; locked?: boolean; lockCompany?: boolean }) {
  const set = (p: Partial<JobDraft>) => onChange({ ...f, ...p });
  const templates = data.templates.filter(t => !t.code || t.code === f.company);
  const [tpl, setTpl] = useState("");
  const applyTemplate = async (id: string) => {
    setTpl(id);
    const t = templates.find(t => String(t.id) === id);
    if (!t) return;
    if (f.advert.trim() && !(await confirmDialog("Replace the advert with this template?", { confirmLabel: "Replace" }))) { setTpl(""); return; }
    set({ advert: t.body });
  };

  return (
    <div className="space-y-5">
      <Panel title="The job">
        <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-2 border-0 p-0 m-0 mt-2">
          <L label="Job title"><input className={field} style={fieldStyle} value={f.title} maxLength={120} onChange={e => set({ title: e.target.value })} required /></L>
          <L label="Company">
            <select className={field} style={fieldStyle} value={f.company} disabled={lockCompany} onChange={e => set({ company: e.target.value })}>
              {data.companies.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </L>
          <L label="Team"><input className={field} style={fieldStyle} value={f.team} maxLength={200} placeholder="e.g. Paint shop, Rentals warehouse" onChange={e => set({ team: e.target.value })} /></L>
          <L label="Location"><input className={field} style={fieldStyle} value={f.location} maxLength={200} onChange={e => set({ location: e.target.value })} /></L>
          <L label="Employment type"><input className={field} style={fieldStyle} value={f.employmentType} maxLength={200} placeholder="e.g. Full time · fixed term 6 months" onChange={e => set({ employmentType: e.target.value })} /></L>
          <L label="Salary"><input className={field} style={fieldStyle} value={f.salary} maxLength={200} placeholder="e.g. £28,000 to £32,000 a year" onChange={e => set({ salary: e.target.value })} /></L>
          <L label="Hours"><input className={field} style={fieldStyle} value={f.hours} maxLength={200} placeholder="e.g. Mon–Fri, 08:00–16:30" onChange={e => set({ hours: e.target.value })} /></L>
          <L label="Hiring manager">
            <select className={field} style={fieldStyle} value={f.hiringManagerId} onChange={e => set({ hiringManagerId: e.target.value })}>
              <option value="">Pick someone</option>
              {data.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </L>
          <L label="Date to fill by"><input type="date" className={field} style={fieldStyle} value={f.fillBy} onChange={e => set({ fillBy: e.target.value })} /></L>
          <L label="Closing date"><input type="date" className={field} style={fieldStyle} value={f.closingDate} onChange={e => set({ closingDate: e.target.value })} /></L>
          <L label="Number to hire"><input type="number" min={1} max={99} className={field} style={fieldStyle} value={f.numberToHire} onChange={e => set({ numberToHire: e.target.value })} /></L>
          <L label="Priority">
            <select className={field} style={fieldStyle} value={f.priority} onChange={e => set({ priority: e.target.value })}>
              {PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </L>
          <L label="Budgeted role?">
            <select className={field} style={fieldStyle} value={f.budgeted} onChange={e => set({ budgeted: e.target.value as JobDraft["budgeted"] })}>
              <option value="">Not said</option><option value="yes">Yes, it&apos;s in the budget</option><option value="no">No, a new cost</option>
            </select>
          </L>
        </fieldset>
      </Panel>

      <Panel title="Advert" note="Shown on the careers pages and job boards once the job is approved and published."
        actions={!locked && templates.length > 0 ? (
          <select aria-label="Start from a template" className="text-sm rounded px-2 py-1 border" style={fieldStyle} value={tpl} onChange={e => applyTemplate(e.target.value)}>
            <option value="">Start from a template…</option>
            {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        ) : undefined}>
        <textarea aria-label="Advert" className={`${field} min-h-[220px]`} style={fieldStyle} value={f.advert} maxLength={20000} disabled={locked} onChange={e => set({ advert: e.target.value })}
          placeholder="What the job is, what they'll do, what we're looking for, and what we offer." />
      </Panel>

      <Panel title="Stages for this job" note="The ten stages from Sage. Switching stages off for one job comes with the applicants board.">
        <ol className="m-0 pl-5 text-sm text-white grid sm:grid-cols-2 gap-x-6">{DEFAULT_STAGES.map(s => <li key={s.key}>{s.label}</li>)}</ol>
      </Panel>
    </div>
  );
}

export { Btn };
