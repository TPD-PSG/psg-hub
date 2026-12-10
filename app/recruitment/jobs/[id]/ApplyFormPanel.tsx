"use client";

// Recruitment stage 2 (board 2 "Apply form", 10 Dec 2026): which fields the job's apply form shows.
// Name, email, right to work and consent are always asked; the rest are off, optional or required,
// plus up to 10 questions of the job's own.
import { useState } from "react";
import { FIELD_RULES, FIELD_RULE_LABEL, type ApplyForm, type FieldRule, type Question } from "@/lib/recruitmentCore";
import { Btn, Panel, field, fieldStyle, muted } from "../../recUi";

const ROWS: { key: "phone" | "address" | "cv" | "portfolio"; label: string }[] = [
  { key: "phone", label: "Phone" },
  { key: "address", label: "Address" },
  { key: "cv", label: "CV (PDF, Word or a photo)" },
  { key: "portfolio", label: "Link to, or photos of, their work" },
];

export default function ApplyFormPanel({ value, onSave, locked, busy }: { value: ApplyForm; onSave: (f: ApplyForm) => Promise<unknown>; locked: boolean; busy: boolean }) {
  const [f, setF] = useState(value);
  const dirty = JSON.stringify(f) !== JSON.stringify(value);
  const setQ = (i: number, p: Partial<Question>) => setF({ ...f, questions: f.questions.map((q, j) => (j === i ? { ...q, ...p } : q)) });
  return (
    <Panel title="Apply form" note="Name, email, right to work in the UK (No is politely declined) and how long we may keep their details are always asked.">
      <table className="w-full text-sm mt-1">
        <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className="py-1 font-normal">Field</th><th className="py-1 font-normal">Setting</th></tr></thead>
        <tbody>
          {ROWS.map(r => (
            <tr key={r.key} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
              <td className="py-1.5 text-white">{r.label}</td>
              <td className="py-1.5">
                <select aria-label={`${r.label} setting`} className="text-sm rounded px-2 py-1 border" style={fieldStyle} disabled={locked} value={f[r.key]}
                  onChange={e => setF({ ...f, [r.key]: e.target.value as FieldRule })}>
                  {FIELD_RULES.filter(x => r.key !== "cv" || x !== "off").map(x => <option key={x} value={x}>{FIELD_RULE_LABEL[x]}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="text-sm font-bold text-white mt-4 mb-1">The job&apos;s own questions</h3>
      <div className="space-y-2">
        {f.questions.map((q, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] items-center">
            <input aria-label={`Question ${i + 1}`} className={field} style={fieldStyle} value={q.label} maxLength={300} disabled={locked} onChange={e => setQ(i, { label: e.target.value })} placeholder="e.g. Do you hold a full UK driving licence?" />
            <select aria-label={`Question ${i + 1} answer`} className="text-sm rounded px-2 py-1.5 border" style={fieldStyle} value={q.kind} disabled={locked} onChange={e => setQ(i, { kind: e.target.value as Question["kind"] })}>
              <option value="text">Written answer</option><option value="yesno">Yes or no</option>
            </select>
            <label className="text-xs flex items-center gap-1 text-white"><input type="checkbox" checked={q.required} disabled={locked} onChange={e => setQ(i, { required: e.target.checked })} />Required</label>
            <button type="button" aria-label={`Remove question ${i + 1}`} disabled={locked} className="px-2" style={{ color: "#FFB4A8" }} onClick={() => setF({ ...f, questions: f.questions.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        {!locked && f.questions.length < 10 && <Btn onClick={() => setF({ ...f, questions: [...f.questions, { label: "", kind: "text", required: false }] })}>+ Add a question</Btn>}
      </div>
      {!locked && <div className="mt-3"><Btn kind="primary" onClick={() => onSave({ ...f, questions: f.questions.filter(q => q.label.trim()) })} disabled={busy || !dirty}>{dirty ? "Save apply form" : "Saved"}</Btn></div>}
    </Panel>
  );
}
