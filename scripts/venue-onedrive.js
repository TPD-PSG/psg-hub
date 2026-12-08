// Venue documents from OneDrive (8 Dec 2026): start.sh runs this every 30 minutes beside the app. It asks the
// running app to read the SharePoint venue library and bring linked venues' documents up to date (OneDrive
// → Hub only), then has AI read new and changed files into the venues' cells, up to 10 rounds in a row while venues are still waiting. Does nothing without CRON_SECRET;
// the app does nothing until its Microsoft 365 app is set up.
const secret = process.env.CRON_SECRET;
const url = `http://127.0.0.1:${process.env.PORT || 3000}/api/venues/onedrive/run`;

async function main() {
  if (!secret) return console.log("[venue-onedrive] CRON_SECRET isn't set, so venue documents aren't read from OneDrive");
  for (let run = 1; run <= 10; run++) {
    const res = await fetch(url, { method: "POST", headers: { "x-cron-secret": secret, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(300_000) });
    const body = await res.json().catch(() => ({}));
    if (body.off) return;
    console.log(`[venue-onedrive] run ${run}: HTTP ${res.status} ${body.error ?? `${body.synced ?? 0} synced, ${body.failed ?? 0} failed, ${body.read ?? 0} read by AI, ${body.waiting ?? 0} waiting`}`);
    if (!(body.waiting > 0) || !res.ok) return;
  }
}

main().catch(e => { console.error("[venue-onedrive] failed:", e && e.message); process.exitCode = 1; });
