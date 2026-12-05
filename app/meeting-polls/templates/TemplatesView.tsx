"use client";

// Meeting poll templates (stage 4): start a poll from one, edit it (name, length, where, note and
// people), or delete it. Shared ones (the starters) are edited by admins; anyone can make their own,
// here or with "Save as a template" on the new-poll form.
import { useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { WHERE_LABEL, lengthText, type WhereKind } from "@/lib/meetingPollsCore";

type T = { id: number; title: string; lengthMins: number; whereKind: WhereKind; whereText: string | null; forProduction: boolean; invitees: { name: string; userId?: number; mustAttend: boolean }[]; shared: boolean; canEdit: boolean };
export type TemplateList = { templates: T[]; admin: boolean };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const line = { border: "1px solid var(--psg-card-border)" };

export default function TemplatesView({ initial }: { initial: TemplateList }) {
  const [list, setList] = useState(initial.templates);
  async function remove(t: T) {
    if (!(await confirmDialog(`Delete the template “${t.title}”?${t.shared ? " It's shared, so it goes for everyone." : ""} Polls already made from it aren't changed.`, { confirmLabel: "Delete", danger: true }))) return;
    const r = await fetch(`/api/meeting-polls/templates/${t.id}`, { method: "DELETE" });
    if (!r.ok) return alertDialog((await r.json().catch(() => ({}))).error ?? "That didn't work.");
    setList(list.filter(x => x.id !== t.id));
  }
  const groups: [string, T[]][] = [["Shared with everyone", list.filter(t => t.shared)], ["Yours", list.filter(t => !t.shared)]];
  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/meeting-polls" className="text-xs hover:underline" style={muted}>← Meeting polls</Link>
          <h1 className="text-2xl font-bold text-white mt-1">Meeting poll templates</h1>
          <p className="text-sm mt-1" style={muted}>A template fills in a poll&apos;s name, length, where, note and people. You pick the times each time.</p>
        </div>
        <Link href="/meeting-polls/new?template=new" className="text-sm font-semibold px-3 py-2 rounded-lg" style={{ backgroundColor: "var(--psg-blue)", color: "#fff" }}>+ New template</Link>
      </div>
      {groups.map(([label, rows]) => (
        <section key={label} className="space-y-2" aria-label={label}>
          <h2 className="text-[11px] uppercase tracking-wider font-semibold" style={muted}>{label}</h2>
          {rows.length === 0 ? <div className="rounded-xl border p-4 text-sm" style={{ ...card, ...muted }}>{label === "Yours" ? "None yet. Make one here, or use “Save as a template” when making a poll." : "None."}</div> : (
            <ul className="rounded-xl border divide-y" style={card}>
              {rows.map(t => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3" style={{ borderColor: "var(--psg-card-border)" }}>
                  <div className="flex-1 min-w-[200px]">
                    <div className="font-semibold text-white">{t.title}</div>
                    <div className="text-xs" style={muted}>{lengthText(t.lengthMins)} · {WHERE_LABEL[t.whereKind] ?? t.whereKind}{t.whereText ? ` (${t.whereText})` : ""}{t.forProduction ? " · for productions" : ""}
                      {t.invitees.length ? ` · ${t.invitees.map(i => i.name + (i.mustAttend ? " (must)" : "")).join(", ")}` : ""}</div>
                  </div>
                  <Link href={`/meeting-polls/new?use=${t.id}${t.forProduction ? "&for=production" : ""}`} className="text-sm px-3 py-1.5 rounded text-white" style={line}>Use</Link>
                  {t.canEdit && <Link href={`/meeting-polls/new?template=${t.id}`} className="text-sm px-3 py-1.5 rounded text-white" style={line}>Edit</Link>}
                  {t.canEdit && <button type="button" onClick={() => remove(t)} className="text-sm px-3 py-1.5 rounded" style={{ border: "1px solid rgba(248,113,113,0.5)", color: "#fca5a5" }}>Delete</button>}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
