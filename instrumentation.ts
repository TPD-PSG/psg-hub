// Runs once when the Hub's server starts (Next.js instrumentation). Marketing stage 1e (6 Dec 2026):
// every five minutes, send approved marketing posts whose time has come. Only on the live server
// (production); locally and in tests nothing is sent unless someone presses "Post due now".
// Stage 3a: approved newsletters go out 30 at a time. Stage 2f: once an hour, the Google Ads check too (spend, results, the cap and cost-per-click rules).
// Stage 3b: once an hour, new Google reviews are read too. Stage 3d-2: press releases go out each tick.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  // Venue directory part 2 (6 Dec 2026): after each deploy, read the tech spec sizes of any venue not read yet
  setTimeout(() => {
    import("./lib/venueSizes").then(m => m.readAllVenueSizes())
      .then(r => { if (r.venues) console.log(`[venue sizes] read ${r.venues} venue(s): filled ${r.filled}, to check ${r.toCheck}`); })
      .catch(e => console.error("[venue sizes]", e instanceof Error ? e.message : e));
  }, 90e3);
  // Its own encryption key (round 5 audit, 13 Dec 2026): after each deploy, private details still on the old key move to PRIVATE_SEAL_KEY
  if (process.env.PRIVATE_SEAL_KEY) setTimeout(() => {
    import("./lib/resealPrivate").then(m => m.resealPrivate())
      .then(r => { if (r.moved || r.unreadable) console.log(`[private details] moved ${r.moved} to the new key${r.unreadable ? `, ${r.unreadable} couldn't be opened (left as they were)` : ""}`); })
      .catch(e => console.error("[private details]", e instanceof Error ? e.message : e));
  }, 60e3);
  // Storage stage 3 (9 Dec 2026): once an hour, pick up paid deposits and warn 4 weeks before one runs out
  const storageCheck = () => import("./lib/storageBookingServer").then(m => m.runStorageDeposits())
    .then(r => { if (r.warned) console.log(`[storage deposits] warned about ${r.warned}`); })
    .catch(e => console.error("[storage deposits]", e instanceof Error ? e.message : e));
  setTimeout(storageCheck, 120e3);
  setInterval(storageCheck, 3600e3);
  // Crew jobs (12 Dec 2026): once an hour, confirmed crew-only jobs go Out on their first day and Returned after their last
  const crewJobs = () => import("./lib/crewJobStatus").then(m => m.runCrewJobStatuses())
    .then(r => { if (r.out || r.returned) console.log(`[crew jobs] ${r.out} out, ${r.returned} returned`); })
    .catch(e => console.error("[crew jobs]", e instanceof Error ? e.message : e));
  setTimeout(crewJobs, 140e3);
  setInterval(crewJobs, 3600e3);
  // Weekly payment runs (18 Dec 2026): once an hour, make this Friday's and next Friday's runs and fill them
  const weeklyRuns = () => import("./lib/paymentRuns").then(m => m.keepWeeklyRuns())
    .then(r => { if (r.made || r.added || r.asked || r.cleared) console.log(`[weekly runs] made ${r.made}, added ${r.added}, asked ${r.asked}, cleared ${r.cleared}`); })
    .catch(e => console.error("[weekly runs]", e instanceof Error ? e.message : e));
  setTimeout(weeklyRuns, 150e3);
  setInterval(weeklyRuns, 3600e3);
  // Remittances (18 Dec 2026): once an hour, from 9am on a run's pay day, a run whose Wise file was made is marked
  // paid and each supplier is emailed their remittance with the PDF, unless Finance held them
  const remits = () => import("./lib/remittanceSend").then(m => m.sendDueRemittances())
    .then(r => { if (r.runs) console.log(`[remittances] ${r.runs} runs, ${r.sent} sent, ${r.noEmail} no email, ${r.failed} failed`); })
    .catch(e => console.error("[remittances]", e instanceof Error ? e.message : e));
  setTimeout(remits, 155e3);
  setInterval(remits, 3600e3);
  // Sent documents (19 Dec 2026): fill in what went before copies were kept, once (each only once; after remittances)
  setTimeout(() => import("./lib/sentBackfill").then(m => m.backfillSent())
    .then(r => { if (r.invoices + r.statements + r.reminders + r.remittances + r.failed) console.log(`[sent backfill] ${r.invoices} invoices, ${r.statements} statements, ${r.reminders} reminders, ${r.remittances} remittances, ${r.failed} failed`); })
    .catch(e => console.error("[sent backfill]", e instanceof Error ? e.message : e)), 200e3);
  // Wise bank feed (13 Dec 2026): once an hour, read new money in, once WISE_API_TOKEN is set
  if (process.env.WISE_API_TOKEN) {
    const wise = () => import("./lib/wiseFeed").then(m => m.checkWise())
      .then(r => { if ("error" in r) console.error("[wise]", r.error); else if (r.added) console.log(`[wise] ${r.added} new`); })
      .catch(e => console.error("[wise]", e instanceof Error ? e.message : e));
    setTimeout(wise, 160e3);
    setInterval(wise, 3600e3);
  }
  // Events stage 3.4 (19 Dec 2026): every 15 minutes, tell crew at an event when a tea or meal break is due, and the
  // events team when someone passes 12 h or 14 h (once each)
  const eventHours = () => import("./lib/eventHours").then(m => m.runEventHoursAlerts())
    .then(n => { if (n) console.log(`[event hours] ${n} alert${n === 1 ? "" : "s"}`); })
    .catch(e => console.error("[event hours]", e instanceof Error ? e.message : e));
  setTimeout(eventHours, 165e3);
  setInterval(eventHours, 900e3);
  // Events stage 3.5 (19 Dec 2026): every 3 hours, the Met Office forecast for events in the next week, checked against
  // supplier wind limits (the events team are told once a day when a day goes over)
  const eventWeather = () => import("./lib/eventWeather").then(m => m.runWeatherCheck())
    .then(n => { if (n) console.log(`[event weather] ${n} over-limit alert${n === 1 ? "" : "s"}`); })
    .catch(e => console.error("[event weather]", e instanceof Error ? e.message : e));
  setTimeout(eventWeather, 175e3);
  setInterval(eventWeather, 3 * 3600e3);
  // Events 4.3: event management fees still unpaid a week before the build, and at it (once each)
  const eventFees = () => import("./lib/eventFeeWarn").then(m => m.runEventFeeWarnings()).catch(e => console.error("[event fee warnings]", e));
  setTimeout(eventFees, 185e3);
  setInterval(eventFees, 6 * 3600e3);
  // Events 5.2: checklist items overdue, booked suppliers' certificates missing, invoices waiting on the client (once each)
  const eventAlerts = () => import("./lib/eventAlerts").then(m => m.runEventAlerts())
    .then(n => { if (n) console.log(`[event alerts] ${n} sent`); })
    .catch(e => console.error("[event alerts]", e instanceof Error ? e.message : e));
  setTimeout(eventAlerts, 195e3);
  setInterval(eventAlerts, 6 * 3600e3);
  // Apps development stage 4 (15 Dec 2026): once an hour, post Hub notices whose start date has come to Teams (once each)
  const hubNotices = () => import("./lib/devApps").then(m => m.postDueNotices())
    .then(n => { if (n) console.log(`[hub notices] posted ${n} to Teams`); })
    .catch(e => console.error("[hub notices]", e instanceof Error ? e.message : e));
  setTimeout(hubNotices, 155e3);
  setInterval(hubNotices, 3600e3);
  // Apps development stage 9 (16 Dec 2026): every 2 minutes, check each launching or live app answers (two misses in
  // a row = down: incident + alert to the Apps people and ticked Teams channels); once a day, drop old daily counts
  const appHealth = () => import("./lib/devHealth").then(m => m.runHealthChecks())
    .then(r => { const ev = r.filter(x => x.event); if (ev.length) console.log(`[app health] ${ev.map(x => `${x.key} ${x.event}`).join(", ")}`); })
    .catch(e => console.error("[app health]", e instanceof Error ? e.message : e));
  setTimeout(appHealth, 65e3);
  setInterval(appHealth, 120e3);
  const appHealthPrune = () => import("./lib/devHealth").then(m => m.pruneHealthDays()).catch(e => console.error("[app health] prune", e instanceof Error ? e.message : e));
  setInterval(appHealthPrune, 86400e3);
  // Apps development stage 5 (15 Dec 2026): every five minutes, file new emails in the shared support mailbox
  // (APPS_SUPPORT_MAILBOX) under the app they were for. Off until that setting is there.
  if (process.env.APPS_SUPPORT_MAILBOX) {
    const support = () => import("./lib/devApps").then(m => m.readSupportMailbox())
      .then(r => { if ("error" in r && r.error) console.error("[apps support mailbox]", r.error); else if ("added" in r && r.added) console.log(`[apps support mailbox] filed ${r.added}`); })
      .catch(e => console.error("[apps support mailbox]", e instanceof Error ? e.message : e));
    setTimeout(support, 175e3);
    setInterval(support, 300e3);
  }
  // Repeating invoices (13 Dec 2026): once an hour, make the drafts whose date has come and tell Finance
  const recurring = () => import("./lib/recurringInvoices").then(m => m.runRecurringInvoices())
    .then(r => { if (r.made) console.log(`[repeating invoices] made ${r.made} draft(s)`); })
    .catch(e => console.error("[repeating invoices]", e instanceof Error ? e.message : e));
  setTimeout(recurring, 145e3);
  setInterval(recurring, 3600e3);
  // Recruitment stage 5 (10 Dec 2026): once an hour, new starters whose start date has come become staff records
  const starters = () => import("./lib/recruitmentOffers").then(m => m.runStarters())
    .then(r => { if (r.made) console.log(`[recruitment] ${r.made} new starter(s) made staff records`); })
    .catch(e => console.error("[recruitment starters]", e instanceof Error ? e.message : e));
  setTimeout(starters, 150e3);
  setInterval(starters, 3600e3);
  // Recruitment stage 6: delete applicants on the keeping rules (this job only / talent pool), hourly
  const retention = () => import("./lib/recruitmentPool").then(m => m.runRetention())
    .then(r => { if (r.jobOnly || r.talentPool) console.log(`[recruitment] deleted ${r.jobOnly} job-only and ${r.talentPool} talent-pool applicant(s) on the keeping rules`); })
    .catch(e => console.error("[recruitment retention]", e instanceof Error ? e.message : e));
  setTimeout(retention, 170e3);
  setInterval(retention, 3600e3);
  // Rentals website stage 5 (11 Dec 2026): every minute, send the approved Friday offers email once its
  // time (Friday 11:30) has come, 30 at a time (Microsoft 365's pace), from rentals@
  let rentalsSending = false;
  const rentalsEmail = async () => {
    if (rentalsSending) return;
    rentalsSending = true;
    try {
      const r = await (await import("./lib/rentalEmail")).runRentalEmails(30);
      if (r.sent || r.failed) console.log(`[rentals friday email] sent ${r.sent}, failed ${r.failed}`);
    } catch (e) { console.error("[rentals friday email]", e instanceof Error ? e.message : e); }
    finally { rentalsSending = false; }
  };
  setTimeout(rentalsEmail, 100e3);
  setInterval(rentalsEmail, 60e3);
  // PSG Apps (13 Dec 2026): every five minutes, notify Apps viewers of new failed payments in the apps, and send
  // the daily (weekdays) and weekly (Mondays) summary emails once 07:30 London has come
  let appsRunning = false;
  const appsAlerts = async () => {
    if (appsRunning) return;
    appsRunning = true;
    try {
      const r = await (await import("./lib/appsAlerts")).runAppsAlerts();
      if (r.failed || r.daily || r.weekly) console.log(`[apps] ${r.failed} new failed payment(s) notified; summaries sent: ${r.daily} daily, ${r.weekly} weekly`);
    } catch (e) { console.error("[apps alerts]", e instanceof Error ? e.message : e); }
    finally { appsRunning = false; }
  };
  setTimeout(appsAlerts, 180e3);
  setInterval(appsAlerts, 300e3);
  if (process.env.MARKETING_POSTING === "off") return;
  const { runDuePosts } = await import("./lib/marketingPosting");
  const { runAds } = await import("./lib/marketingAds");
  const { runNewsletters } = await import("./lib/marketingEmail");
  const { runReviews } = await import("./lib/marketingGbp");
  const { runAppsDraft, runAppsIssues } = await import("./lib/appsNewsletter");
  const { runPress } = await import("./lib/marketingPress");
  let running = false;
  let adsAt = 0;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runDuePosts();
      if (r.posted || r.failed) console.log(`[marketing posting] posted ${r.posted}, failed ${r.failed}, waiting ${r.waiting}`);
      // Stage 3a: approved newsletters, 30 emails a tick
      const nl = await runNewsletters(30);
      if (nl.sent || nl.failed) console.log(`[marketing newsletter] sent ${nl.sent}, failed ${nl.failed}`);
      // PSG mailing list stage 6: the monthly Apps newsletter, sharing the 30 a tick
      await runAppsIssues(30 - nl.sent - nl.failed).then(x => { if (x.sent || x.failed) console.log(`[apps newsletter] sent ${x.sent}, failed ${x.failed}`); }).catch(e => console.error("[apps newsletter]", e instanceof Error ? e.message : e));
      // Stage 3d-2: approved press releases, each journalist on their own, 30 a tick
      await runPress(30).then(p => { if (p.sent || p.failed) console.log(`[marketing press] sent ${p.sent}, failed ${p.failed}`); }).catch(e => console.error("[marketing press]", e instanceof Error ? e.message : e));
      if (Date.now() - adsAt >= 3600e3) {
        adsAt = Date.now();
        // PSG mailing list stage 6: on the 1st, draft last month's Apps newsletter and tell the approvers
        await runAppsDraft().then(d => { if (d.drafted) console.log(`[apps newsletter] drafted ${d.drafted}`); }).catch(e => console.error("[apps newsletter draft]", e instanceof Error ? e.message : e));
        // Stage 3b: Google reviews (on its own, so an Ads problem doesn't stop it)
        await runReviews().then(v => { if (v.added || v.failed.length) console.log(`[marketing reviews] ${v.added} new${v.failed.length ? `, problems: ${v.failed.join("; ")}` : ""}`); }).catch(e => console.error("[marketing reviews]", e instanceof Error ? e.message : e));
        const a = await runAds();
        if (a.brands) console.log(`[marketing ads] ${a.brands} brand(s), cap paused ${a.capPaused}, resumed ${a.resumed}, cost-per-click paused ${a.cpcPaused}${a.failed.length ? `, problems: ${a.failed.join("; ")}` : ""}`);
      }
    } catch (e) {
      console.error("[marketing posting]", e instanceof Error ? e.message : e);
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 60e3);
  setInterval(tick, 5 * 60e3);
}
