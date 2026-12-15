"use client";

// Assets (15 Dec 2026): pieces the asset screens share: the shapes from the API, the status badge,
// the tabs and the table. Styles match Storage.
import Link from "next/link";
import { ASSET_STATUS, ASSET_TYPES, STATUS_TONE, type AssetStatus, type AssetType } from "@/lib/assetsCore";
import { fmtDate, fmtMoney } from "@/lib/format";

export { btn, btnMain, pill, fileAsDataUrl } from "@/app/storage/items/ui";
export { card, inp, lbl, muted, send, Row } from "@/app/storage/bookings/BookingForm";

export type CompanyOpt = { id: number; name: string; shortName: string | null; slug: string | null; isTws: boolean };
export type AssetRow = {
  id: number; number: string; entityId: number; type: string; name: string; make: string | null; model: string | null; serial: string | null;
  supplierId: number | null; supplierName: string | null; boughtAt: string | null; cost: number | null; warrantyEnd: string | null; sageRef: string | null;
  bookValue: number | null; bookValueAt: string | null; replacementValue: number | null; location: string | null; status: string; nightRunRef: string | null; notes: string | null;
  createdAt: string; updatedAt: string;
  entity: { id: number; name: string; shortName: string | null }; supplier: { id: number; name: string } | null;
  files: { id: number; kind: string; name: string; mime: string; createdAt: string }[];
  issues: { id: number; userId: number | null; personName: string; issuedAt: string; signedAt: string | null; dueBack: string | null; cage?: boolean }[];
  outs?: { id: number; site: string | null; dueBack: string | null; outAt: string; production: { id: number; name: string } | null }[]; // stage 8
  setAsides?: { id: number; personName: string; startDate: string | null }[]; // stage 4
};
export type AssetEventRow = { id: number; at: string; kind: string; text: string; userName: string | null };

export const typeLabel = (t: string) => ASSET_TYPES[t as AssetType] ?? t;
export const companyShort = (e: { name: string; shortName: string | null }) => e.shortName ?? e.name;

export function StatusBadge({ s }: { s: string }) {
  const t = STATUS_TONE[s] ?? STATUS_TONE.spare;
  return <span style={{ padding: "2px 9px", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", borderRadius: 4, background: t.bg, color: t.fg }}>{ASSET_STATUS[s as AssetStatus] ?? s}</span>;
}

const TABS = [
  { href: "/assets", label: "Register" },
  { href: "/assets/checks", label: "Checks due" }, // stage 2
  { href: "/assets/checks/settings", label: "Types and keepers" },
  { href: "/assets/starters", label: "Starters and leavers" }, // stage 4
  { href: "/assets/out", label: "Out on shows" }, // stage 8
  { href: "/assets/count", label: "Stock check" }, // stage 9
  { href: "/assets/insurance", label: "Insurance list" },
  { href: "/assets/sage", label: "From Sage" }, // stage 10
  { href: "/assets/software", label: "Software" }, // stage 6
  { href: "/assets/mine", label: "My kit" }, // stage 3
  { href: "/assets/policy", label: "Use policy" },
  { href: "/assets/import", label: "Import" },
];
export function AssetTabs({ on }: { on: string }) {
  return (
    <nav aria-label="Assets" className="flex flex-wrap gap-1 border-b" style={{ borderColor: "#22307A" }}>
      {TABS.map(t => (
        <Link key={t.href} href={t.href} aria-current={on === t.href ? "page" : undefined} className="px-3 py-2 text-sm font-semibold no-underline"
          style={on === t.href ? { color: "#fff", borderBottom: "3px solid #C9D2F0" } : { color: "var(--psg-muted)", borderBottom: "3px solid transparent" }}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function AssetTable({ assets, picked, onPick, empty }: { assets: AssetRow[]; picked?: Set<number>; onPick?: (id: number) => void; empty: string }) {
  if (!assets.length) return <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>{empty}</p>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 720 }}>
        <thead>
          <tr className="text-left text-xs" style={{ color: "#7F8BC2" }}>
            {picked && <th className="py-1.5 pr-2" style={{ width: 28 }}><span className="sr-only">Pick</span></th>}
            <th className="py-1.5 pr-3">Number</th><th className="py-1.5 pr-3">Asset</th><th className="py-1.5 pr-3">Company</th><th className="py-1.5 pr-3">Type</th>
            <th className="py-1.5 pr-3">Who has it or where</th><th className="py-1.5 pr-3">Bought</th><th className="py-1.5">Status</th>
          </tr>
        </thead>
        <tbody>
          {assets.map(a => (
            <tr key={a.id} style={{ borderTop: "1px solid #22307A", opacity: a.status === "disposed" ? 0.6 : 1 }}>
              {picked && <td className="py-2 pr-2"><input type="checkbox" checked={picked.has(a.id)} onChange={() => onPick?.(a.id)} aria-label={`Pick ${a.number} ${a.name}`} style={{ width: 16, height: 16 }} /></td>}
              <td className="py-2 pr-3"><Link href={`/assets/${encodeURIComponent(a.number)}`} style={{ color: "#C9D2F0", fontFamily: "monospace", fontSize: 12 }}>{a.number}</Link></td>
              <td className="py-2 pr-3"><strong className="text-white">{a.name}</strong>{(a.make || a.model || a.serial) && <span className="block text-xs" style={{ color: "var(--psg-muted)" }}>{[a.make, a.model].filter(Boolean).join(" ")}{a.serial ? ` · S/N ${a.serial}` : ""}</span>}</td>
              <td className="py-2 pr-3">{companyShort(a.entity)}</td>
              <td className="py-2 pr-3">{typeLabel(a.type)}</td>
              <td className="py-2 pr-3">{a.issues?.[0] ? <><strong className="text-white">{a.issues[0].personName}</strong>{a.issues[0].cage ? <span className="block text-xs" style={{ color: "var(--psg-muted)" }}>from the tool cage</span> : !a.issues[0].signedAt && <span className="block text-xs" style={{ color: "#F2C46B" }}>not signed for yet</span>}</> : a.outs?.[0] ? <span style={{ color: "#C9D2F0" }}>Out on {a.outs[0].production?.name ?? a.outs[0].site}</span> : a.setAsides?.[0] ? <span style={{ color: "#C9D2F0" }}>Set aside for {a.setAsides[0].personName}</span> : a.location ?? <span style={{ color: "var(--psg-muted)" }}>Not set</span>}</td>
              <td className="py-2 pr-3">{a.boughtAt ? fmtDate(a.boughtAt) : "—"}{a.cost != null && <span className="block text-xs" style={{ color: "var(--psg-muted)" }}>{fmtMoney(a.cost)}</span>}</td>
              <td className="py-2"><StatusBadge s={a.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
