"use client";
// Flag something on a hire to Finance (3 Dec 2026): a button, then what Finance has been told and
// whether they've done it. Used for the hire's invoice, each booked person's pay and each sub-hire.
import { useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { api } from "@/components/rentals/shared";
import { gbp } from "@/components/rentals/format";
import { muted } from "@/lib/twsUi";

export type Flag = { id: number; kind: string; status: string; netAmount: number; vatAmount: number; reference: string | null; flaggedAt: string; doneAt: string | null; paidAt?: string | null; flaggedBy?: { name: string } | null; doneBy?: { name: string } | null };

const link = { color: "var(--tws-accent-ink)" } as const;

/** `body` says what's flagged; `now` is what it would come to if flagged again (to spot a change). */
export default function FinanceFlag({ hireId, url, flag, body, label, now, small = false, before, onChange }: {
  hireId?: number; url?: string; // where to flag: a hire's flags, or e.g. a repair's flag route
  flag: Flag | null | undefined; body: Record<string, unknown>; label: string; now?: number | null; small?: boolean;
  before?: () => Promise<boolean>; onChange: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const base = url ?? `/api/rentals/hires/${hireId}/flags`;
  const cls = `${small ? "text-xs" : "text-sm"} font-semibold`;
  async function raise() {
    setBusy(true);
    try {
      if (before && !(await before())) return;
      if (await api(base, "POST", body)) onChange();
    } finally { setBusy(false); }
  }
  async function withdraw() {
    if (!flag || !(await confirmDialog("Withdraw this from Finance? They'll no longer see it to do.", { confirmLabel: "Withdraw" }))) return;
    setBusy(true);
    try { if (await api(`${base}?flag=${flag.id}`, "DELETE")) onChange(); } finally { setBusy(false); }
  }
  if (!flag) return <button type="button" disabled={busy} className={cls} style={link} onClick={raise}>{label}</button>;
  if (flag.status === "done") return (
    <span className={small ? "text-xs" : "text-sm"} style={{ color: "var(--tws-ink)" }}>
      ✓ Done by Finance{flag.doneAt ? ` ${fmtDate(flag.doneAt)}` : ""}{flag.reference ? ` · ref ${flag.reference}` : ""}
    </span>
  );
  const changed = now != null && Math.abs(now - flag.netAmount) > 0.005;
  return (
    <span className={`flex gap-2 items-center flex-wrap ${small ? "text-xs" : "text-sm"}`}>
      <span style={muted}>With Finance · {gbp(flag.netAmount)}{flag.vatAmount ? " + VAT" : ""} · flagged {fmtDate(flag.flaggedAt)}</span>
      {changed && <span style={{ color: "var(--tws-warn-ink)" }}>Now {gbp(now!)}</span>}
      {changed && <button type="button" disabled={busy} className={cls} style={link} onClick={raise}>Update Finance</button>}
      <button type="button" disabled={busy} className={cls} style={{ color: "var(--tws-bad-ink)" }} onClick={withdraw}>Withdraw</button>
    </span>
  );
}
