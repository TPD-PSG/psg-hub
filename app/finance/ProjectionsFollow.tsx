"use client";
// Finance › Projections (13 Dec 2026): a year that follows on from the year before. Shown on the Weekly cash
// (cash and VAT owed at the start) and the Balance sheet (last year end's figures): which year it follows,
// "Start from the year before" when there's an earlier year, and "Type my own" to stop following (today's
// figures stay as typed ones).
import { useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";

export type Follow = {
  on: { yearEnd: string; label: string; number: number; versionId: number; cash: number; vat: number } | null;
  missing: boolean;
  can: { yearEnd: string; label: string } | null;
};

const muted = { color: "var(--psg-muted)" };
const link = "text-xs underline";

export function FollowOn({ id, canEdit, follow, onChanged }: { id: number; canEdit: boolean; follow: Follow | undefined; onChanged: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!follow || (!follow.on && !follow.missing && !follow.can)) return null;
  const set = async (followOn: boolean) => {
    setBusy(true); setErr("");
    const r = await fetch(`/api/finance/projections/versions/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ followOn }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setErr(d.error ?? "Couldn't change that."); return; }
    await onChanged();
  };
  const year = (ye: string) => `the year to ${fmtDate(ye)}`;
  return (
    <div className="rounded border px-3 py-2 text-xs space-y-1" style={{ borderColor: "var(--psg-card-border)" }} role="status">
      {follow.on ? (
        <p style={muted}>
          <span className="text-white">Follows on from {year(follow.on.yearEnd)} ({follow.on.label}, its main version).</span>{" "}
          Cash at the start ({fmtMoney(follow.on.cash, { whole: true })}), VAT owed ({fmtMoney(follow.on.vat, { whole: true })}), losses brought forward and last year end&apos;s
          balance sheet are that year&apos;s year-end figures, and change when it does.{" "}
          {canEdit && <button type="button" disabled={busy} onClick={() => void set(false)} className={link} style={{ color: "var(--psg-blue)" }}>Type my own instead</button>}
        </p>
      ) : follow.missing ? (
        <p style={{ color: "#fbbf24" }}>
          This year was set to follow on from the year before, but that year has no versions now, so the figures typed here are used.{" "}
          {canEdit && <button type="button" disabled={busy} onClick={() => void set(false)} className={link}>Stop following</button>}
        </p>
      ) : follow.can && (
        <p style={muted}>
          This year&apos;s starting figures are typed in.{" "}
          {canEdit && <button type="button" disabled={busy} onClick={() => void set(true)} className={link} style={{ color: "var(--psg-blue)" }}>Start from {year(follow.can.yearEnd)} instead ({follow.can.label})</button>}
        </p>
      )}
      {err && <p className="text-red-400" role="alert">{err}</p>}
    </div>
  );
}
