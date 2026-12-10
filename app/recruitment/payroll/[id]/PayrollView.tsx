"use client";

// Finance: what to add to Sage payroll for a new starter, then "Added to Sage".
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import type { payrollDetails } from "@/lib/recruitmentOffers";
import { Btn, Panel, muted, shortDay } from "../../recUi";

type P = Exclude<NonNullable<Awaited<ReturnType<typeof payrollDetails>>>, "forbidden">;

export default function PayrollView({ p }: { p: P }) {
  const [done, setDone] = useState(p.doneAt);
  const [busy, setBusy] = useState(false);
  const f = p.details;
  const rows: [string, string][] = f ? [
    ["Name", p.name], ["Email", p.email], ["Company", p.company], ["Job", p.jobTitle], ["Salary", p.salary], ["Hours", p.hours ?? ""], ["Start date", p.startDate],
    ["Date of birth", f.dateOfBirth.split("-").reverse().join("/")], ["Address", f.address], ["National Insurance number", f.niNumber],
    ["Name on account", f.bankName], ["Sort code", f.sortCode.replace(/(\d\d)(\d\d)(\d\d)/, "$1-$2-$3")], ["Account number", f.accountNumber],
    ["Emergency contact", `${f.emergencyName} (${f.emergencyRelationship}), ${f.emergencyPhone}`],
  ] : [];
  return (
    <Panel title={`${p.name} · ${p.company}`} note="Private: only Finance sees this page, and each look is logged on their recruitment record.">
      {f ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm m-0">
          {rows.map(([k, v]) => <div key={k} className="contents"><dt style={muted}>{k}</dt><dd className="m-0 text-white break-words">{v}</dd></div>)}
        </dl>
      ) : <p className="text-sm m-0" style={{ color: "#FFB4A8" }}>Their details can&apos;t be opened. Ask them to fill in a new form.</p>}
      <div className="mt-3">
        {done ? <p className="text-sm m-0" style={{ color: "#7FE0A8" }}>Added to Sage{p.doneBy ? ` by ${p.doneBy}` : ""} on {shortDay(done)}.</p> : (
          <Btn kind="primary" disabled={busy} onClick={async () => {
            setBusy(true);
            const r = await fetch(`/api/recruitment/payroll/${p.applicantId}`, { method: "POST" });
            const x = await r.json().catch(() => ({}));
            setBusy(false);
            if (!r.ok) return alertDialog(x.error ?? "That didn't work.");
            setDone(new Date().toISOString());
          }}>Added to Sage</Btn>
        )}
      </div>
    </Panel>
  );
}
