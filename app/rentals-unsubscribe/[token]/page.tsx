// The Friday offers email's unsubscribe page (stage 5): no login, one button.
import { prisma } from "@/lib/prisma";
import { psgSpaceTokens } from "@/lib/spaceTheme";
import Unsubscribe from "./Unsubscribe";

export const metadata = { title: "Unsubscribe · PSG Rentals", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = /^[A-Za-z0-9_-]{16,64}$/.test(token) ? await prisma.rentalEmailSend.findUnique({ where: { token }, select: { to: true } }) : null;
  const already = s ? !!(await prisma.rentalEmailOptOut.findUnique({ where: { email: s.to }, select: { id: true } })) : false;
  return (
    <div style={{ ...psgSpaceTokens(), minHeight: "100vh", background: "var(--tws-ground)", color: "var(--tws-ink)", fontFamily: "Montserrat, system-ui, sans-serif", padding: "24px 16px" } as React.CSSProperties}>
      <div style={{ maxWidth: 520, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo on a public page */}
        <span style={{ background: "#fff", padding: "4px 8px", alignSelf: "flex-start", display: "flex" }}><img src="/psg-logo.png" alt="Production Solutions Group" style={{ height: 36, width: "auto" }} /></span>
        <div style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)", padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
          {s ? <Unsubscribe token={token} email={s.to} already={already} /> : <>
            <h1 style={{ margin: 0, fontSize: 22 }}>That link isn&apos;t valid any more</h1>
            <p style={{ margin: 0 }}>Reply to the email and we&apos;ll take you off the Friday offers.</p>
          </>}
        </div>
      </div>
    </div>
  );
}
