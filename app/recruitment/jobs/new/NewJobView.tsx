"use client";

// Recruitment: a new job (build plan stage 1, 10 Dec 2026). Saved as a draft; the next step on the job
// is to send it to a director for approval.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { alertDialog } from "@/components/Dialogs";
import type { RecJobFormData } from "@/lib/recruitment";
import JobForm, { blankJob, jobBody, Btn } from "../JobForm";

export default function NewJobView({ form, company, me }: { form: RecJobFormData; company: string; me: number | null }) {
  const router = useRouter();
  const [f, setF] = useState(() => blankJob(company, me));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.title.trim()) return alertDialog("Give the job a title.");
    setBusy(true);
    const r = await fetch("/api/recruitment/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(jobBody(f)) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(d.error ?? "That didn't save.");
    router.push(`/recruitment/jobs/${d.id}`);
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-white m-0">New job</h2>
        <Btn kind="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save draft"}</Btn>
      </div>
      <JobForm form={form} value={f} onChange={setF} />
      <div className="flex justify-end"><Btn kind="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save draft"}</Btn></div>
    </div>
  );
}
