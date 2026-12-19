// Storage, stage 2 (9 Dec 2026): a client login's storage quotes and bookings, to read and accept.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { serverApi } from "@/lib/serverApi";
import { psgSpaceTokens } from "@/lib/spaceTheme";
import type { QuoteData } from "@/lib/storageBookingCore";
import ClientShell from "../my-builds/ClientShell";
import { clientEventsLink } from "@/lib/eventClient"; // Events 4.2
import MyStorage from "./MyStorage";
import MyItems, { type ClientStorage } from "./MyItems";
import MyInvoices, { type ClientInvoice } from "./MyInvoices";

export const metadata = { title: "Your storage · PSG" };

export default async function MyStoragePage() {
  const session = await auth();
  if (!session) redirect("/login?callbackUrl=/my-storage");
  const data = await serverApi<{ me?: { company: string }; bookings?: { id: number; quote: QuoteData }[]; storage?: ClientStorage[]; invoices?: ClientInvoice[]; error?: string }>("/api/my-storage");
  return (
    <div style={{ ...psgSpaceTokens(), fontFamily: "var(--tws-font), system-ui, sans-serif" } as React.CSSProperties}>
      <ClientShell brand={null} company={data?.me?.company ?? null} home="/my-storage" nav={[{ href: "/my-builds", label: "Builds" }, { href: "/my-hires", label: "Hires" }, { href: "/my-storage", label: "Storage", on: true }, ...(await clientEventsLink(Number((session.user as { id?: string }).id)))]}>
        <div className="px-4 sm:px-10 py-8 flex flex-col gap-5" style={{ maxWidth: 760 }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800 }}>Your storage</h1>
          {data?.storage && <MyItems initial={data.storage} company={data.me?.company ?? null} />}
          {data?.invoices && <MyInvoices invoices={data.invoices} />}
          {data?.bookings ? <MyStorage initial={data.bookings} /> : (
            <p style={{ color: "var(--tws-muted)", margin: 0 }}>Your storage couldn&apos;t be shown. This page is for client logins: if that&apos;s you, ask PSG to link your login to your company.</p>
          )}
        </div>
      </ClientShell>
    </div>
  );
}
