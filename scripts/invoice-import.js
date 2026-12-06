// Emailed invoices (6 Dec 2026): start.sh runs this every 15 minutes beside the app. It asks the
// running app to read the invoice mailboxes (the same call an admin can make), up to 5 times in a
// row while invoices are left over for the next round. It also reads the marketing enquiries inbox. Does nothing without CRON_SECRET; the app
// itself does nothing until a mailbox address is set in the Variables.
const secret = process.env.CRON_SECRET;
const base = `http://127.0.0.1:${process.env.PORT || 3000}`;
const url = `${base}/api/invoice-import`;

async function main() {
  if (!secret) return console.log("[invoice-import] CRON_SECRET isn't set, so the invoice mailboxes aren't read");
  await enquiries();
  for (let run = 1; run <= 5; run++) {
    const res = await fetch(url, { method: "POST", headers: { "x-cron-secret": secret }, signal: AbortSignal.timeout(90_000) });
    const body = await res.json().catch(() => ({}));
    if (body.off) return; // no mailbox switched on yet
    console.log(`[invoice-import] run ${run}: HTTP ${res.status} ${body.summary ?? body.error ?? ""}`.trim());
    if (!(body.deferred > 0)) return;
  }
}

// Marketing stage 2e: the enquiries inbox becomes leads, once a round (off until its address is set)
async function enquiries() {
  try {
    const res = await fetch(`${base}/api/marketing/enquiries/import`, { method: "POST", headers: { "x-cron-secret": secret }, signal: AbortSignal.timeout(60_000) });
    const body = await res.json().catch(() => ({}));
    if (!body.off) console.log(`[enquiries] HTTP ${res.status} ${body.summary ?? body.error ?? ""}`.trim());
  } catch (e) {
    console.error("[enquiries] failed:", e && e.message);
  }
}

main().catch(e => { console.error("[invoice-import] failed:", e && e.message); process.exitCode = 1; });
