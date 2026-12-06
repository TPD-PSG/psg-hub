// Emailed invoices (6 Dec 2026): start.sh runs this every 15 minutes beside the app. It asks the
// running app to read the invoice mailboxes (the same call an admin can make), up to 5 times in a
// row while invoices are left over for the next round. Does nothing without CRON_SECRET; the app
// itself does nothing until a mailbox address is set in the Variables.
const secret = process.env.CRON_SECRET;
const url = `http://127.0.0.1:${process.env.PORT || 3000}/api/invoice-import`;

async function main() {
  if (!secret) return console.log("[invoice-import] CRON_SECRET isn't set, so the invoice mailboxes aren't read");
  for (let run = 1; run <= 5; run++) {
    const res = await fetch(url, { method: "POST", headers: { "x-cron-secret": secret }, signal: AbortSignal.timeout(90_000) });
    const body = await res.json().catch(() => ({}));
    if (body.off) return; // no mailbox switched on yet
    console.log(`[invoice-import] run ${run}: HTTP ${res.status} ${body.summary ?? body.error ?? ""}`.trim());
    if (!(body.deferred > 0)) return;
  }
}

main().catch(e => { console.error("[invoice-import] failed:", e && e.message); process.exitCode = 1; });
