// Background jobs (email import, daily notifications, backups) record each run here so the
// Hub Settings status panel can show when they last ran and whether it worked. Stored in the
// Setting table as `job:<name>` → JSON. Plain CommonJS so scripts/backup.js can use it too.

/** How often each job should run, and what counts as overdue (hours). */
const JOBS = {
  "report-import": { label: "Show-report email import", lateAfterH: 1 },
  "invoice-import": { label: "Invoice email import", lateAfterH: 1 }, // only once a mailbox is switched on
  "backup-hourly": { label: "Hourly database backup", lateAfterH: 3 },
  "notify-daily": { label: "Daily notifications", lateAfterH: 26 },
  "backup-daily": { label: "Daily database backup", lateAfterH: 26 },
  "venue-onedrive": { label: "Venue documents from OneDrive", lateAfterH: 26 }, // only once the Microsoft 365 app can read the library
};

/**
 * Record one run. Never throws: a status write must not break the job itself.
 * `lastOkAt` is kept from earlier runs so a failure still shows when it last worked.
 */
async function recordRun(db, job, ok, summary) {
  try {
    const key = `job:${job}`;
    const prev = await db.setting.findUnique({ where: { key } });
    let lastOkAt = null;
    try { lastOkAt = prev ? JSON.parse(prev.value).lastOkAt ?? null : null; } catch { /* ignore */ }
    const at = new Date().toISOString();
    const value = JSON.stringify({ at, ok: !!ok, summary: String(summary ?? "").slice(0, 300), lastOkAt: ok ? at : lastOkAt });
    await db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  } catch (err) {
    console.error(`[job-status] couldn't record ${job}:`, err && err.message);
  }
  // Any job's run is a chance to spot another that has stopped (e.g. the hourly backup
  // notices the import has gone quiet)
  await alertAdmins(db);
}

/**
 * Notify admins once when a job starts failing or goes overdue, and once when it's working
 * again. `job-alert:<name>` remembers what was last sent so every run doesn't repeat it.
 * Never throws.
 */
async function alertAdmins(db, now = new Date()) {
  try {
    const [jobs, sent, admins] = await Promise.all([
      readJobStatus(db, now),
      db.setting.findMany({ where: { key: { startsWith: "job-alert:" } } }),
      db.user.findMany({ where: { role: "admin" }, select: { id: true } }),
    ]);
    const lastSent = Object.fromEntries(sent.map(r => [r.key.slice(10), r.value]));
    for (const j of jobs) {
      const key = `job-alert:${j.job}`;
      const problem = j.state === "failing" || j.state === "late";
      let title = null, body = null;
      if (problem && lastSent[j.job] !== j.state) {
        title = j.state === "failing" ? `${j.label} failed` : `${j.label} is overdue`;
        body = j.state === "failing"
          ? `${j.summary || "No details"}${j.lastOkAt ? ` · last worked ${fmt(j.lastOkAt)}` : ""}`
          : `Hasn't run since ${fmt(j.lastRunAt)}.`;
        await db.setting.upsert({ where: { key }, update: { value: j.state }, create: { key, value: j.state } });
      } else if (j.state === "ok" && lastSent[j.job]) {
        title = `${j.label} is working again`;
        body = j.summary || null;
        await db.setting.delete({ where: { key } });
      }
      if (title && admins.length) {
        await db.notification.createMany({ data: admins.map(a => ({ userId: a.id, title, body, link: "/admin/settings" })) });
      }
    }
  } catch (err) {
    console.error("[job-status] couldn't check for alerts:", err && err.message);
  }
}

const fmt = iso => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

/** Every known job with its last run and a state: ok, late, failing or never. */
async function readJobStatus(db, now = new Date()) {
  const rows = await db.setting.findMany({ where: { key: { startsWith: "job:" } } });
  const byKey = Object.fromEntries(rows.map(r => [r.key.slice(4), r.value]));
  return Object.entries(JOBS).map(([job, meta]) => {
    let run = null;
    try { run = byKey[job] ? JSON.parse(byKey[job]) : null; } catch { /* ignore */ }
    let state = "never";
    if (run) {
      const ageH = (now.getTime() - new Date(run.at).getTime()) / 3600e3;
      state = !run.ok ? "failing" : ageH > meta.lateAfterH ? "late" : "ok";
    }
    return { job, label: meta.label, lateAfterH: meta.lateAfterH, state, lastRunAt: run?.at ?? null, lastOkAt: run?.lastOkAt ?? null, summary: run?.summary ?? null };
  });
}

module.exports = { JOBS, recordRun, readJobStatus, alertAdmins };
