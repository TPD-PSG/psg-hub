"use client";
// The Clients list (13 Dec 2026): each row opens the client. Shows their latest and next work and what's missing
// for invoicing; for Finance also what they owe, how much is overdue and this year's sales.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isOpen } from "@/lib/bdPipeline";
import { fmtDate, fmtMoney } from "@/lib/format";
import { BLANK_CLIENT, type Client } from "./bdTypes";

export type ClientFigures = { id: number; last: WorkRef | null; next: WorkRef | null; missing: string[]; overLimit?: boolean; owed?: number; overdue?: number; salesThisYear?: number; salesLastYear?: number; creditLimit?: number | null; avgDaysToPay?: number | null; avgDaysLate?: number | null; paidCount?: number };
type WorkRef = { kind: "production" | "job"; id: number; name: string; date: string };

const muted = { color: "var(--psg-muted)" };
const workHref = (w: WorkRef) => (w.kind === "production" ? `/productions/${w.id}` : `/jobs/${w.id}`);

/** The Edit form's starting values for a client. */
export const editFormOf = (c: Client): typeof BLANK_CLIENT => ({ name: c.name, type: c.type, website: c.website ?? "", address: c.address ?? "", notes: c.notes ?? "", billingName: c.billingName ?? "", billingAddress: c.billingAddress ?? "", billingEmail: c.billingEmail ?? "", paymentTermsDays: c.paymentTermsDays ?? "", accountRef: c.accountRef ?? "", companyNumber: c.companyNumber ?? "", archived: !!c.archivedAt, creditLimit: c.creditLimit ?? "" });

export default function ClientsList({ clients, figures, finance, onEdit }: {
  clients: Client[];
  figures: Map<number, ClientFigures>;
  finance: boolean;
  onEdit: (c: Client) => void;
}) {
  const router = useRouter();
  return (
    <div className="rounded-lg border divide-y" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)" }}>
      {clients.map(c => {
        const f = figures.get(c.id);
        const openDeals = (c.opportunities ?? []).filter(o => isOpen(o.stage)).length;
        const href = `/clients/${c.id}`;
        return (
          <div key={c.id} role="link" tabIndex={0} aria-label={`Open ${c.name}`} onClick={() => router.push(href)} onKeyDown={e => { if (e.key === "Enter") router.push(href); }}
            className="px-4 py-3 grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1.3fr)_auto] items-start cursor-pointer hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)" }}>
            <div className="min-w-0">
              <Link href={href} onClick={e => e.stopPropagation()} className="text-sm font-medium text-white hover:underline">{c.targetAccount && <span title="Target account" style={{ color: "#5b8def" }}>★ </span>}{c.name}</Link>
              {c.archivedAt && <span className="ml-2 text-[10px] uppercase tracking-wide rounded px-1.5 py-0.5" style={{ backgroundColor: "rgba(255,255,255,0.08)", color: "var(--psg-muted)" }}>Archived</span>}
              <div className="text-xs capitalize" style={muted}>{c.type}{c.opportunities ? ` · ${openDeals} open deal${openDeals === 1 ? "" : "s"}` : ""}</div>
              {c.targetAccount && <div className="text-xs" style={{ color: openDeals ? "var(--psg-muted)" : "#fbbf24" }}>Target · {c.targetOwner?.name ?? "no owner"}{openDeals ? "" : " · no open deal"}</div>}
              {f?.overLimit && <div className="text-xs mt-0.5" style={{ color: "#f87171" }}>Over credit limit{finance && f.creditLimit != null ? ` (${fmtMoney(f.creditLimit, { whole: true })})` : ""}</div>}
              {!!f?.missing.length && <div className="text-xs mt-0.5" style={{ color: "#fbbf24" }}>Missing: {f.missing.join(", ")}</div>}
            </div>
            <div className="text-xs space-y-0.5 min-w-0" style={muted}>
              <div className="truncate">Latest: {f?.last ? <Link href={workHref(f.last)} onClick={e => e.stopPropagation()} className="text-white hover:underline">{f.last.name}</Link> : "none"}{f?.last && ` · ${fmtDate(f.last.date)}`}</div>
              <div className="truncate">Next: {f?.next ? <Link href={workHref(f.next)} onClick={e => e.stopPropagation()} className="text-white hover:underline">{f.next.name}</Link> : "none booked"}{f?.next && ` · ${fmtDate(f.next.date)}`}</div>
            </div>
            <div className="text-xs space-y-0.5 md:text-right" style={muted}>
              {finance && f && <>
                <div>Owes <span className="text-white">{fmtMoney(f.owed ?? 0)}</span>{(f.overdue ?? 0) > 0.004 && <span style={{ color: "#f87171" }}> · {fmtMoney(f.overdue!)} overdue</span>}</div>
                <div>This year <span className="text-white">{fmtMoney(f.salesThisYear ?? 0, { whole: true })}</span> · last {fmtMoney(f.salesLastYear ?? 0, { whole: true })}</div>
                {f.avgDaysToPay != null && (
                  <div title={`Average of ${f.paidCount ?? 0} invoice${f.paidCount === 1 ? "" : "s"} paid in full in the last 12 months`}>
                    Pays in <span className="text-white">{f.avgDaysToPay} days</span>
                    {(f.avgDaysLate ?? 0) > 0 && <span style={{ color: (f.avgDaysLate ?? 0) > 7 ? "#f87171" : undefined }}> · {f.avgDaysLate} late</span>}
                  </div>
                )}
              </>}
            </div>
            <button type="button" onClick={e => { e.stopPropagation(); onEdit(c); }} className="text-xs px-2 py-1 rounded border shrink-0 hover:bg-white/5 justify-self-start md:justify-self-end" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Edit</button>
          </div>
        );
      })}
    </div>
  );
}
