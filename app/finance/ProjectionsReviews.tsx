"use client";
// Finance › Projections quarterly reviews (13 Dec 2026, Toby: review pack + sign-off, admins sign): the year's
// four quarters, and one review: the quarter and the year so far against the projection, by Sage code with a
// comment each, the re-forecast and the cash outlook, comments, the PDF, and sign-off.
import { useCallback, useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { confirmDialog, promptDialog } from "@/components/Dialogs";

type Q = { quarter: number; start: string; end: string; ended: boolean; review: { id: number; signed: boolean; started: boolean } | null };
type Totals = { projIn: number; projOut: number; actIn: number; actOut: number };
type Sum = { yearEnd: number; lowest: { amount: number; date: string | null }; profit: number; afterTax: number | null };
type Figures = {
  quarter: number; start: string; end: string; versionId: number; version: string;
  weeks: { fromDate: string | null; toDate: string | null }; quarterTotals: Totals; yearTotals: Totals;
  rows: { dir: "in" | "out"; code: string | null; name: string | null; projected: number; actual: number; diff: number }[];
  unmatched: { in: number; out: number };
  reforecast: { through: string | null; before: Sum; after: Sum };
  outlook: { lowestAfter: { amount: number; date: string } | null; bank: { amount: number | null; asOf: string | null } | null; warnBelow: number };
};
type Review = {
  id: number; quarter: number; company: string; yearEnd: string; figures: Figures | null; figuresAt: string | null; summary: string; actions: string; notes: Record<string, string>;
  by: string | null; signed: { at: string; by: string | null } | null; canEdit: boolean; admin: boolean; mayEdit: boolean; mainId: number | null;
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const border = { borderColor: "var(--psg-card-border)" };
const red = "#f87171", green = "#4ade80";
const whole = (n: number) => fmtMoney(n, { whole: true });
const p2 = (n: number) => Math.round(n * 100) / 100;
const diffColor = (d: number) => (Math.abs(d) < 0.5 ? "var(--psg-muted)" : d > 0 ? green : red);
/** a difference: + for better, "£0" for under 50p either way */
const diffText = (d: number) => (Math.abs(d) < 0.5 ? "£0" : `${d > 0 ? "+" : ""}${whole(d)}`);
const send = async (url: string, method: string, body?: unknown) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  const d = r ? await r.json().catch(() => ({})) : {};
  return r?.ok ? { ok: true as const, data: d } : { ok: false as const, error: (d as { error?: string }).error ?? "That didn't work. Try again." };
};

export function QuarterReviews({ projectionId, onOpenVersion }: { projectionId: number; onOpenVersion: (versionId: number) => void }) {
  const [qs, setQs] = useState<Q[] | null>(null);
  const [can, setCan] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const r = await fetch(`/api/finance/projections/reviews?projectionId=${projectionId}`).catch(() => null);
    if (!r?.ok) { setErr("Couldn't load the reviews."); return; }
    const d = await r.json(); setQs(d.quarters); setCan(d.canEdit); setErr("");
  }, [projectionId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the year's reviews
  useEffect(() => { void load(); }, [load]);
  const start = async (q: number) => {
    const r = await send("/api/finance/projections/reviews", "POST", { projectionId, quarter: q });
    if (!r.ok) { setErr(r.error); return; }
    await load(); setOpen(Number(r.data.id));
  };
  if (err && !qs) return <p className="text-sm text-red-400">{err}</p>;
  if (!qs) return <p className="text-sm" style={muted}>Loading…</p>;
  return (
    <div className="space-y-3">
      <p className="text-xs" style={muted}>A review for each quarter: how it went against the projection, a re-forecast and the cash outlook, with your comments. The Hub starts one when a quarter ends; an admin signs it off.</p>
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
      <div className="flex flex-wrap gap-2">
        {qs.map(q => (
          <div key={q.quarter} className="rounded border px-3 py-2 text-sm min-w-[11rem]" style={card}>
            <div className="text-white font-medium">Quarter {q.quarter}</div>
            <div className="text-xs" style={muted}>{fmtDate(q.start)} to {fmtDate(q.end)}</div>
            <div className="mt-1 text-xs">
              {q.review ? (
                <button type="button" className="underline text-white" onClick={() => setOpen(open === q.review!.id ? null : q.review!.id)}>
                  {open === q.review.id ? "Close" : "Open"}</button>
              ) : q.ended ? (can ? <button type="button" className="underline text-white" onClick={() => void start(q.quarter)}>Start the review</button> : <span style={muted}>Not started</span>)
                : <span style={muted}>Not ended yet</span>}
              {q.review && <span className="ml-2 font-semibold" style={{ color: q.review.signed ? green : "#fbbf24" }}>{q.review.signed ? "signed off" : "draft"}</span>}
            </div>
          </div>
        ))}
      </div>
      {open && <ReviewView key={open} id={open} onChanged={load} onClosed={() => { setOpen(null); void load(); }} onOpenVersion={onOpenVersion} />}
    </div>
  );
}

function ReviewView({ id, onChanged, onClosed, onOpenVersion }: { id: number; onChanged: () => void; onClosed: () => void; onOpenVersion: (versionId: number) => void }) {
  const [r, setR] = useState<Review | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const x = await fetch(`/api/finance/projections/reviews/${id}`).catch(() => null);
    if (!x?.ok) { setErr("Couldn't open the review."); return; }
    setR(await x.json()); setErr("");
  }, [id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the review
  useEffect(() => { void load(); }, [load]);
  if (err && !r) return <p className="text-sm text-red-400">{err}</p>;
  if (!r) return <p className="text-sm" style={muted}>Opening…</p>;
  const f = r.figures;
  const patch = async (body: Record<string, unknown>, reload = true) => {
    const x = await send(`/api/finance/projections/reviews/${id}`, "PATCH", body);
    if (!x.ok) { setErr(x.error); return false; }
    setErr(""); if (reload) await load(); onChanged(); return true;
  };
  const refresh = async () => { setBusy(true); await patch({ refresh: true }); setBusy(false); };
  const signOff = async (on: boolean) => {
    if (on && !(await confirmDialog(`Sign off the quarter ${r.quarter} review? Its figures and comments are then fixed.`, { confirmLabel: "Sign off" }))) return;
    if (!on && !(await confirmDialog("Unlock this review, so it can be changed again?", { confirmLabel: "Unlock" }))) return;
    await patch({ signOff: on });
  };
  const del = async () => {
    if (!(await confirmDialog("Delete this draft review? Its comments go too.", { danger: true, confirmLabel: "Delete" }))) return;
    const x = await send(`/api/finance/projections/reviews/${id}`, "DELETE");
    if (!x.ok) { setErr(x.error); return; }
    onClosed();
  };
  const saveReforecast = async () => {
    if (!f) return;
    const label = await promptDialog(`Save ${f.version} with the real figures to the end of quarter ${r.quarter} as a new version? Its name:`, { confirmLabel: "Save as new version", placeholder: `Q${r.quarter} re-forecast` });
    if (label === null) return;
    const x = await send(`/api/finance/projections/versions/${f.versionId}/roll-in`, "POST", { label: label || `Q${r.quarter} re-forecast`, to: f.end });
    if (!x.ok) { setErr(x.error); return; }
    onOpenVersion(Number(x.data.versionId));
  };
  const t = f?.quarterTotals, y = f?.yearTotals;
  const line = (name: string, proj: number, act: number, sign = 1, strong = false) => {
    const d = p2((act - proj) * sign);
    return (
      <tr className="border-t" style={border}>
        <th scope="row" className={`py-1 pr-3 text-left whitespace-nowrap ${strong ? "font-semibold text-white" : "font-normal"}`} style={strong ? undefined : muted}>{name}</th>
        <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap">{whole(proj)}</td>
        <td className="py-1 px-2 text-right tabular-nums text-white whitespace-nowrap">{whole(act)}</td>
        <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap" style={{ color: diffColor(d) }}>{diffText(d)}</td>
      </tr>
    );
  };
  const head = (a: string, b: string, c: string) => <thead><tr className="text-xs" style={muted}><th /><th scope="col" className="px-2 text-right font-medium">{a}</th><th scope="col" className="px-2 text-right font-medium">{b}</th><th scope="col" className="px-2 text-right font-medium">{c}</th></tr></thead>;
  return (
    <div className="rounded-lg border p-4 space-y-4 text-sm" style={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-white font-semibold">{r.company} · quarter {r.quarter} review{f ? ` · ${fmtDate(f.start)} to ${fmtDate(f.end)}` : ""}</div>
          <div className="text-xs mt-1" style={muted}>
            {f ? `Checked against ${f.version}` : "No figures yet"}{r.figuresAt ? `, figures from ${fmtDate(r.figuresAt)}` : ""}{f?.weeks.toDate ? ` (whole weeks${f.weeks.fromDate ? ` from w/c ${fmtDate(f.weeks.fromDate)}` : ""} to w/c ${fmtDate(f.weeks.toDate)})` : ""}.
            {f && r.mainId && r.mainId !== f.versionId ? " The year's main version has changed since: work the figures out again to use it." : ""}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <a href={`/api/finance/projections/reviews/${id}/pdf`} target="_blank" rel="noopener" className="px-3 py-1.5 rounded text-sm font-medium border" style={{ ...border, ...muted }}>Download PDF</a>
          {r.canEdit && <button type="button" disabled={busy} onClick={() => void refresh()} className="px-3 py-1.5 rounded text-sm font-medium border disabled:opacity-50" style={{ ...border, ...muted }}>{busy ? "Working it out…" : "Work the figures out again"}</button>}
          {r.mayEdit && f && <button type="button" onClick={() => void saveReforecast()} className="px-3 py-1.5 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Save the re-forecast as a version</button>}
          {r.admin && !r.signed && <button type="button" onClick={() => void signOff(true)} className="px-3 py-1.5 rounded text-sm font-medium border" style={{ ...border, color: green }}>Sign off</button>}
          {r.canEdit && <button type="button" onClick={() => void del()} className="px-3 py-1.5 rounded text-sm font-medium text-red-400">Delete</button>}
        </div>
      </div>
      {r.signed && (
        <div className="rounded border px-3 py-2 flex flex-wrap items-center gap-3" style={{ borderColor: "rgba(74,222,128,0.4)", backgroundColor: "rgba(74,222,128,0.08)" }}>
          <span className="text-white">Signed off{r.signed.by ? ` by ${r.signed.by}` : ""} on {fmtDate(r.signed.at)}. It&apos;s fixed.</span>
          {r.admin && <button type="button" className="text-xs underline" style={muted} onClick={() => void signOff(false)}>Unlock</button>}
        </div>
      )}
      {err && <p className="text-red-400" role="alert">{err}</p>}
      {f && t && y && <>
        <div className="grid xl:grid-cols-2 gap-4">
          <div>
            <div className="text-white font-semibold text-sm mb-1">This quarter</div>
            <table>{head("Projected", "Real", "Difference")}<tbody>
              {line("Money in", t.projIn, t.actIn)}{line("Money out", t.projOut, t.actOut, -1)}{line("Net", t.projIn - t.projOut, t.actIn - t.actOut, 1, true)}
            </tbody></table>
          </div>
          <div>
            <div className="text-white font-semibold text-sm mb-1">The year so far</div>
            <table>{head("Projected", "Real", "Difference")}<tbody>
              {line("Money in", y.projIn, y.actIn)}{line("Money out", y.projOut, y.actOut, -1)}{line("Net", y.projIn - y.projOut, y.actIn - y.actOut, 1, true)}
            </tbody></table>
          </div>
        </div>
        {(f.unmatched.in > 0 || f.unmatched.out > 0) && <p className="text-xs" style={muted}>Bank lines not coded yet: {whole(f.unmatched.in)} in, {whole(f.unmatched.out)} out. Code them on Reconciliation, then work the figures out again.</p>}
        <div>
          <div className="text-white font-semibold text-sm mb-1">This quarter by Sage code, biggest difference first</div>
          <div className="overflow-x-auto"><table className="w-full">
            <thead><tr className="text-xs text-left" style={muted}><th scope="col" className="py-1 pr-3 font-medium">Sage code</th><th scope="col" className="px-2 text-right font-medium">Projected</th><th scope="col" className="px-2 text-right font-medium">Real</th><th scope="col" className="px-2 text-right font-medium">Difference</th><th scope="col" className="px-2 font-medium">Comment</th></tr></thead>
            <tbody>
              {f.rows.map(x => {
                const key = `${x.dir}|${x.code ?? ""}`;
                const d = x.dir === "in" ? x.diff : -x.diff;
                return (
                  <tr key={key} className="border-t align-top" style={border}>
                    <th scope="row" className="py-1 pr-3 text-left font-normal whitespace-nowrap"><span style={muted}>{x.dir === "in" ? "In" : "Out"} · </span><span className="text-white">{x.code ?? "Not coded"}</span>{x.name && <span className="inline-block max-w-[12rem] truncate align-bottom" style={muted} title={x.name}>&nbsp;{x.name}</span>}</th>
                    <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap">{whole(x.projected)}</td>
                    <td className="py-1 px-2 text-right tabular-nums text-white whitespace-nowrap">{whole(x.actual)}</td>
                    <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap" style={{ color: diffColor(d) }}>{diffText(d)}</td>
                    <td className="py-1 px-2 min-w-[14rem]">
                      {r.canEdit
                        ? <input aria-label={`Comment on ${x.code ?? "not coded"}`} className="w-full rounded px-2 py-0.5 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}
                            defaultValue={r.notes[key] ?? ""} onBlur={e => { if (e.target.value.trim() !== (r.notes[key] ?? "")) void patch({ note: { key, text: e.target.value } }); }} />
                        : <span style={muted}>{r.notes[key] ?? ""}</span>}
                    </td>
                  </tr>
                );
              })}
              {!f.rows.length && <tr><td colSpan={5} className="py-2" style={muted}>No money in or out this quarter.</td></tr>}
            </tbody>
          </table></div>
        </div>
        <div className="grid xl:grid-cols-2 gap-4">
          <div>
            <div className="text-white font-semibold text-sm mb-1">Re-forecast</div>
            <p className="text-xs mb-1" style={muted}>{f.version} with the real figures rolled in{f.reforecast.through ? ` to w/c ${fmtDate(f.reforecast.through)}` : ""}.</p>
            <table>{head(f.version, "Re-forecast", "Difference")}<tbody>
              {line("Cash at the year end", f.reforecast.before.yearEnd, f.reforecast.after.yearEnd)}
              {line("Lowest point", f.reforecast.before.lowest.amount, f.reforecast.after.lowest.amount)}
              {line("Profit before tax", f.reforecast.before.profit, f.reforecast.after.profit)}
              {f.reforecast.before.afterTax != null && f.reforecast.after.afterTax != null && line("Profit after tax", f.reforecast.before.afterTax, f.reforecast.after.afterTax)}
            </tbody></table>
          </div>
          <div>
            <div className="text-white font-semibold text-sm mb-1">Cash outlook</div>
            <ul className="text-sm space-y-1">
              {f.outlook.lowestAfter && <li>Lowest point from the quarter end: <b style={{ color: f.outlook.lowestAfter.amount < f.outlook.warnBelow ? red : "#fff" }}>{whole(f.outlook.lowestAfter.amount)}</b> in w/c {fmtDate(f.outlook.lowestAfter.date)}{f.outlook.lowestAfter.amount < f.outlook.warnBelow ? `, below the warning level (${whole(f.outlook.warnBelow)})` : ""}.</li>}
              {f.outlook.bank?.amount != null && <li style={muted}>Bank balance {whole(f.outlook.bank.amount)}{f.outlook.bank.asOf ? ` on ${fmtDate(f.outlook.bank.asOf)}` : ""}.</li>}
            </ul>
          </div>
        </div>
      </>}
      <div className="grid md:grid-cols-2 gap-4">
        {(["summary", "actions"] as const).map(k => (
          <label key={k} className="flex flex-col gap-1 text-xs" style={muted}>{k === "summary" ? "How the quarter went" : "What we'll do"}
            {r.canEdit
              ? <textarea rows={5} className="rounded px-2 py-1 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} defaultValue={r[k]}
                  onBlur={e => { if (e.target.value !== r[k]) void patch({ [k]: e.target.value }); }} />
              : <p className="text-sm whitespace-pre-wrap text-white">{r[k] || "–"}</p>}
          </label>
        ))}
      </div>
    </div>
  );
}
