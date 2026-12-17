"use client";

// Builds by stage, in the space's own look. A build shows in every stage it's in (several can
// run at once); a build between stages shows under the last one it completed. Each card shows
// when it goes out and how, and Mark complete closes that stage (staff). The title opens the
// stage's page, where stages are started. Once Delivery is complete, Mark job complete closes the job
// and it leaves the board (17 Dec 2026).
import { useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { BUILD_STAGES, usesBuildStages, openStagesOf, normStage, buildStageLabel } from "@/lib/buildStages";
import { caps, muted, pageHeader, dayChip } from "@/lib/twsUi";
import type { SpaceData } from "../SpaceHome";
import { londonToday } from "@/lib/today";

export default function BuildBoard({ initial, slug }: { initial: SpaceData; slug: string }) {
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState<number | null>(null);
  const base = `/spaces/${slug}`;
  const builds = data.jobs.filter(usesBuildStages);
  const unstaged = builds.filter(j => !j.stage);
  const today = new Date(londonToday()).getTime();
  const canEdit = data.canEdit !== false;

  async function complete(jobId: number, stage: string) {
    setBusy(jobId);
    const res = await fetch(`/api/jobs/${jobId}/stages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage, action: "complete" }) });
    if (!res.ok) {
      setBusy(null);
      const d = await res.json().catch(() => ({}));
      return alertDialog(d.error ?? "Couldn't mark it complete");
    }
    const fresh = await fetch(`/api/spaces/${slug}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (fresh?.space) setData(fresh);
    setBusy(null);
  }

  async function closeJob(jobId: number, title: string) {
    if (!(await confirmDialog(`Mark ${title} as complete? It comes off the build board and shows under Complete in Build jobs (you can reopen it from the job).`, { confirmLabel: "Mark job complete" }))) return;
    setBusy(jobId);
    const res = await fetch(`/api/jobs/${jobId}/build`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ complete: true }) });
    if (!res.ok) {
      setBusy(null);
      const d = await res.json().catch(() => ({}));
      return alertDialog(d.error ?? "Couldn't mark the job complete");
    }
    setData(d => ({ ...d, jobs: d.jobs.filter(j => j.id !== jobId) }));
    setBusy(null);
  }

  const columns = [...(unstaged.length ? [{ key: "", label: "No stage yet" }] : []), ...BUILD_STAGES];
  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{data.space.name}</Link> › Build board</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Build board</h1>
        <span className="text-sm" style={muted}>{builds.length} live build{builds.length === 1 ? "" : "s"}{canEdit ? " · a build shows in every stage it's in; open a stage to start the next ones" : ""}</span>
      </header>

      <div className="px-4 sm:px-10 py-6 overflow-x-auto">
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(210px, 1fr))`, minWidth: columns.length * 220 }}>
          {columns.map((col, ci) => {
            // In this stage now, or between stages with this as the last one done
            const items = builds.filter(j => {
              if (!col.key) return !j.stage;
              const open = openStagesOf(j);
              return open.length ? open.includes(col.key as never) : normStage(j.stage) === col.key;
            });
            const n = col.key ? BUILD_STAGES.findIndex(s => s.key === col.key) : -1;
            const rule = n >= 3 ? "var(--tws-accent)" : n >= 0 ? "var(--tws-char)" : "#a9aeb4";
            return (
              <section key={col.key || "none"} aria-label={col.label} className="flex flex-col" style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)", borderTop: `6px solid ${rule}` }}>
                <h2 className="px-3 py-2.5 flex items-center justify-between gap-2" style={{ margin: 0 }}>
                  <span style={{ ...caps, color: "var(--tws-ink)", letterSpacing: "0.2em" }}>{col.key ? `${n + 1} · ` : ""}{col.label}</span>
                  <span className="text-xs font-bold px-1.5" style={{ background: "var(--tws-tint)" }}>{items.length}</span>
                </h2>
                <ul className="px-2 pb-2 flex flex-col gap-2 flex-1">
                  {items.map(j => {
                    const isOpen = openStagesOf(j).includes(col.key as never);
                    const others = openStagesOf(j).filter(s => s !== col.key);
                    const late = j.endDate && new Date(j.endDate).getTime() < today;
                    return (
                      <li key={j.id} className="p-3 text-sm flex flex-col gap-1" style={{ background: "var(--tws-ground)", opacity: busy === j.id ? 0.5 : 1 }}>
                        <Link href={col.key ? `${base}/jobs/${j.id}/stage/${col.key}` : `${base}/jobs/${j.id}`} className="font-bold break-words hover:underline" style={{ color: "var(--tws-ink)" }}>{j.title}</Link>
                        <span className="text-xs" style={muted}>{[j.number, j.client?.name].filter(Boolean).join(" · ")}</span>
                        {j.forProduction && <Link href={`/productions/${j.forProduction.id}`} className="text-xs font-semibold hover:underline" style={{ color: "var(--tws-accent-ink)" }}>For {j.forProduction.name}</Link>}
                        <span className="text-xs" style={{ color: late ? "var(--tws-bad-ink)" : "var(--tws-muted)", fontWeight: late ? 700 : 400 }}>
                          {j.endDate ? `${late ? "Overdue · " : "Out "}${dayChip(j.endDate).toLowerCase()}` : "No due-out date"}
                          {j.deliveryMethod ? ` · ${j.deliveryMethod === "delivery" ? "delivery" : "collection"}` : ""}
                        </span>
                        {others.length > 0 && <span className="text-[11px]" style={muted}>Also in {others.map(s => buildStageLabel(s)).join(", ")}</span>}
                        {col.key && !isOpen && col.key !== "delivery" && <span className="text-[11px] font-semibold" style={{ color: "var(--tws-accent-ink)" }}>✓ Complete: start the next stages</span>}
                        {col.key === "delivery" && !isOpen && (j.stageRows ?? []).some(r => r.stage === "delivery" && r.status === "done") && (
                          <>
                            <span className="text-[11px] font-semibold" style={{ color: "var(--tws-accent-ink)" }}>✓ Delivered</span>
                            {canEdit && (
                              <div className="flex justify-end mt-1.5">
                                <button type="button" disabled={busy !== null} onClick={() => closeJob(j.id, j.title)} aria-label={`Mark the job ${j.title} complete`}
                                  className="text-xs px-2 py-1.5 font-bold disabled:opacity-40" style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)", border: "1px solid var(--tws-char)" }}>✓ Mark job complete</button>
                              </div>
                            )}
                          </>
                        )}
                        {canEdit && col.key && isOpen && (
                          <div className="flex justify-end mt-1.5">
                            <button type="button" disabled={busy !== null} onClick={() => complete(j.id, col.key)} aria-label={`Mark ${col.label} complete for ${j.title}`}
                              className="text-xs px-2 py-1.5 font-bold disabled:opacity-40" style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)", border: "1px solid var(--tws-char)" }}>✓ Mark complete</button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                  {items.length === 0 && <li className="text-xs px-1 py-2" style={muted}>{ci === 0 && !col.key ? "" : "Nothing here"}</li>}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
