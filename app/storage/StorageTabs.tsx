// Storage (9 Dec 2026): the tabs across the Storage pages (Items and Item requests from stage 4).
import Link from "next/link";

const TABS = [
  { href: "/storage", label: "Site map" },
  { href: "/storage/bookings", label: "Bookings" },
  { href: "/storage/items", label: "Items" },
  { href: "/storage/requests", label: "Item requests" },
  { href: "/storage/tws", label: "TWS requests" }, // stage 6 (10 Dec 2026)
  { href: "/storage/billing", label: "Billing run" },
  { href: "/storage/rates", label: "Rates" },
];

export default function StorageTabs({ on }: { on: string }) {
  return (
    <nav aria-label="Storage" className="flex flex-wrap gap-1 border-b" style={{ borderColor: "#22307A" }}>
      {TABS.map(t => (
        <Link key={t.href} href={t.href} aria-current={on === t.href ? "page" : undefined}
          className="px-3 py-2 text-sm font-semibold no-underline"
          style={on === t.href ? { color: "#fff", borderBottom: "3px solid #C9D2F0" } : { color: "var(--psg-muted)", borderBottom: "3px solid transparent" }}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
