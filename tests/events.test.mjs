import { run } from "./lib.mjs";
import { eventsRoleOf, visibleGroups, sectionOn, hiddenProdSections, eventNumber, datesLine, shortDates, eventDays, cleanTeamRoles, teamRowStatus, splitEventFee, weeklyFeePayments, checklistDue, checklistStatus, checklistOwner, cleanTemplateItems, roleSees, cleanRules, certSummary, bookingStatus, cleanPower, cleanPasses, passTotal, supplierSchedule, planHeadcount, empTemplate, cleanEmp, empLabel, cleanNumbers, licenceWhen, readLicence, cleanCancellation, cancellationRows, feeSummary, cleanInsurance, insuranceRows, isEventsEnquiry, cleanEnquiry, enquiryStatus, holdEnds } from "../lib/eventsCore.ts";
import { BASE } from "./lib.mjs";
import { readDaily, forecastLabel, windCheck, weatherRows, isStale, readSaved } from "../lib/eventWeatherCore.ts";
import { readSite, siteCheck, crewLabel, sitesLine, siteDays } from "../lib/eventSitesCore.ts";
import { readInfo, patchPart, publicView, cardRows } from "../lib/eventPublicCore.ts";
import { readCall, readPayment, needsClient, fundTotals, canPay, fundStatement, payLabel, reconciliation, statementCsv } from "../lib/eventFundsCore.ts";
import { readItem, itemShow, readDecision, readDates, keyDates, clientFund, readAccess } from "../lib/eventClientCore.ts";
import { stagePaid, dueByBuild, feeWarning } from "../lib/eventFeeWarnCore.ts";
import { dashboard } from "../lib/eventDashboardCore.ts";
import { readAsk, prompt as claudePrompt, factText, TASKS as CLAUDE_TASKS } from "../lib/eventClaudeCore.ts";
import { overdueItems, waitingTooLong, certProblems, unsent, listLine } from "../lib/eventAlertsCore.ts";
import { readWrapJson, patchWrap, readRating, budgetRows, margin as wrapMargin, extras as wrapExtras, feeLine, closeBlockers, nextYear } from "../lib/eventWrapCore.ts";
import { readSponsor, readTrader, readFundraise, paperworkLine, traderFee, sponsorShow, incomeTotals, fundraiseByKind } from "../lib/eventIncomeCore.ts";
import { cleanTime, cleanRows, cleanChannels, cleanSiteContacts, nowAndNext, typeParts, cleanLineup, cleanCues, cleanArtwork, actRows, typeChase, cleanIssue, issueWhen, issueCounts, breakDue, hoursCheck, workedMinutes, weekOf, hm } from "../lib/eventOnDayCore.ts";
import { cleanSections, starterSections, sectionChip, proposalGaps, sectionHasContent, cleanBeat, trackingSummary, timeSpent, acceptPayments } from "../lib/eventProposalCore.ts";

// Events (build plan, 18 Dec 2026). Stage 1.1: who gets Events and which events, New event, the list, an
// event's page and sections, its production kept out of Productions, and the events roles on the shared
// production sections (budget, contacts).
export default () => run("events", async ({ db, users, login, check, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const member = users.find(u => u.role === "member"), freelancer = users.find(u => u.role === "freelancer"), admin = users.find(u => u.role === "admin");
  const setPerms = (u, p) => db.user.update({ where: { id: u.id }, data: { permissions: JSON.stringify(p) } });
  const made = [];
  const madeSuppliers = [], madeEntities = [], madeHotels = [];
  const madeEnq = { enquiries: [], quotes: [], leads: [], holds: [], brand: null };

  // ── The rules ──────────────────────────────────────────────────────────────
  // Stage 1.2: the Overview's week and Team box
  const wk = eventDays("2027-06-07", "2027-06-11", "2027-06-13", "2027-06-15");
  ok(wk.length === 9 && wk[0].phase === "Build" && wk[4].phase === "Live" && wk[6].phase === "Live" && wk[7].phase === "De-rig", "the week strip runs build, live, de-rig");
  ok(eventDays(null, null, null, null).length === 0, "no dates, no week strip");
  // Stage 1.3: the event management fee
  const sp = splitEventFee(10001, "2027-01-04", "2027-06-07");
  ok(sp.length === 2 && sp[0].amount + sp[1].amount === 10001 && sp[0].dueDate === "2027-01-04" && sp[1].dueDate === "2027-05-24", "a set fee splits in two: on booking, and two weeks before the build");
  const wf = weeklyFeePayments(1000, 2, true, "2027-01-04", "2027-02-07");
  ok(wf.length === 3 && wf[0].amount === 2000 && wf[0].dueDate === "2027-01-04" && wf[2].amount === 1000 && wf[2].label.startsWith("Week 5"), "a weekly fee: an invoice every 2 weeks, in advance, a part week counted as a week");
  ok(weeklyFeePayments(1000, 2, false, "2027-01-04", "2027-01-17")[0].dueDate === "2027-01-17", "…or for weeks worked, due at the end");
  ok(weeklyFeePayments(0, 2, true, "2027-01-04", "2027-02-07").length === 0, "no weekly amount, no invoices");
  const tr = cleanTeamRoles([{ role: "Crew (build)", needed: 16, booked: 12 }, { role: "Site manager", name: "Sam", status: "set" }, { role: "Crew (de-rig)", needed: "" }]);
  ok("data" in tr && teamRowStatus(tr.data[0]).status === "4 to book" && teamRowStatus(tr.data[0]).who === "12 of 16" && teamRowStatus(tr.data[1]).status === "Set" && tr.data[2].needed === null, "Team box: crew numbers, named people, a blank crew row stays a numbers row");
  ok("error" in cleanTeamRoles([{ role: "" }]) && "error" in cleanTeamRoles([{ role: "Crew", needed: -1 }]), "Team box: a row with no role, or a negative number, is refused");
  const P = p => JSON.stringify(p);
  ok(eventsRoleOf("admin", null) === "director", "admins count as directors");
  ok(eventsRoleOf("member", P({ modules: ["productions"] })) === null && eventsRoleOf("member", null) === null, "staff without the Events tick don't get Events");
  ok(eventsRoleOf("member", P({ modules: ["events"], eventsRole: "pm" })) === "pm" && eventsRoleOf("member", P({ modules: ["events"] })) === "lead", "the events role from Admin › Users (events lead if none picked)");
  ok(eventsRoleOf("member", P({ modules: ["finance"] })) === "finance", "the Finance tick counts as Finance for Events");
  ok(eventsRoleOf("freelancer", P({ modules: ["events"], eventsRole: "director" })) === "crew" && eventsRoleOf("client", P({ modules: ["events"] })) === null, "freelancers are always crew; clients never come in through Users");
  const keys = (r, t, o) => visibleGroups(r, t, o).flatMap(g => g.sections.map(s => s.key));
  ok(keys("lead", "outdoor").includes("budget") && keys("lead", "outdoor").includes("overview"), "an events lead sees the budget and overview");
  ok(!keys("crew", "outdoor").includes("budget") && !keys("crew", "outdoor").includes("overview"), "crew don't see the budget or overview");
  ok(hiddenProdSections("crew").includes("budget") && hiddenProdSections("pm").length === 0, "crew are kept out of the production's budget; PMs aren't");
  ok(sectionOn("guests", "awards", null) && !sectionOn("guests", "outdoor", null) && sectionOn("guests", "outdoor", { guests: true }), "sections follow the type, and an event can switch one on");
  ok(eventNumber(2027, 1) === "EV-27-001", "event numbers read EV-27-001");
  ok(datesLine("2027-06-07", "2027-06-11", "2027-06-13", "2027-06-15") === "build 7 Jun, live 11–13 Jun 2027, de-rig to 15 Jun", "the header's dates read like the mock-up");
  ok(shortDates("2027-06-11", "2027-06-13") === "11–13 Jun", "the list's dates read like the mock-up");
  // Set up's rules (stage 1.5b)
  ok(sectionOn("accommodation", "outdoor", null, { typeSections: { accommodation: { outdoor: false } } }) === false && sectionOn("accommodation", "outdoor", { accommodation: true }, { typeSections: { accommodation: { outdoor: false } } }) === true, "Set up's sections per type apply, and an event's own switch still wins");
  ok(roleSees("crew", "contacts", { roleSections: { crew: ["onday", "contacts"] } }) && !roleSees("crew", "contacts") && roleSees("director", "funds", { roleSections: { director: [] } }), "Set up's who-sees-what applies; directors always see everything");
  const cr = cleanRules({ typeSections: { guests: { outdoor: true, boat: true }, nope: { outdoor: true }, overview: { outdoor: false } }, roleSections: { crew: ["onday", "nope"], director: [], wizard: ["budget"] } });
  ok(JSON.stringify(cr) === JSON.stringify({ typeSections: { guests: { outdoor: true } }, roleSections: { crew: ["onday"] } }), "Set up only keeps real sections, types and roles (and never limits directors or the Overview)");
  // Supplier rules (stage 2.1)
  ok(certSummary([{ kind: "Electrical certificate", receivedAt: null, expiresAt: null }], { expiresAt: "2027-12-01" }, "2027-03-01").label === "Electrical certificate missing" && certSummary([], { expiresAt: "2027-04-20" }, "2027-03-01").label === "PLI expires Apr" && certSummary([{ kind: "Wind rating", receivedAt: "2027-01-01", expiresAt: "2026-12-01" }], null, "2027-03-01").label === "Wind rating expired" && certSummary([{ kind: "SIA licences", receivedAt: "2027-01-01", expiresAt: null }], { expiresAt: "2028-01-01" }, "2027-03-01").label === "All in date", "certificates read like the directory: missing, expired, expiring, all in date");
  // Stage 2.5: cancellation charges, the fee line, insurance
  ok(JSON.stringify(cancellationRows([{ fromWeeks: 4, pct: 50 }, { fromWeeks: 12, pct: 25 }, { fromWeeks: 0, pct: 100 }])) === JSON.stringify([{ when: "More than 12 weeks before", pays: "25% of fee" }, { when: "4–12 weeks before", pays: "50% of fee" }, { when: "Less than 4 weeks before", pays: "100% of fee" }]), "cancellation terms read like the mock-up, furthest out first");
  ok("error" in cleanCancellation([{ fromWeeks: 8, pct: 50 }]) && "error" in cleanCancellation([{ fromWeeks: 0, pct: 120 }]) && "error" in cleanCancellation([{ fromWeeks: 0, pct: 10 }, { fromWeeks: 0, pct: 20 }]) && "bands" in cleanCancellation([{ fromWeeks: 0, pct: 100 }]), "cancellation charges need a 0-week charge, 0–100%, and no repeats");
  ok(feeSummary({ feeType: "set", fee: 24000, feeWeekly: null, feeEvery: null, feeInAdvance: true, payments: 4 }) === "Set fee £24,000 · 4 payments" && feeSummary({ feeType: "weekly", fee: null, feeWeekly: 1500, feeEvery: 2, feeInAdvance: false, payments: 0 }) === "Weekly fee £1,500, invoiced every 2 weeks for weeks worked", "the contract's fee line");
  const insR = insuranceRows({ insurer: "Test Insurer", cover: "£10m", expires: "2027-06-30" }, cleanInsurance({ cancellation: { status: "quote", insurer: "Test Cover", amount: 50000 } }), { total: 5, ok: 4 }, "2027-03-01");
  ok(insR.map(r => r.status).join("|") === "In date|Quote in|Missing|1 missing" && insR[0].detail.includes("to 30 Jun 2027"), "the insurance table reads like the mock-up");
  ok(insuranceRows(null, cleanInsurance({}), { total: 0, ok: 0 }, "2027-03-01")[0].tone === "bad" && insuranceRows({ insurer: "", cover: "£5m", expires: "2027-01-01" }, cleanInsurance({}), { total: 0, ok: 0 }, "2027-03-01")[0].status === "Expired", "PSG's cover shows when it isn't set or has run out");
  // Stage 2.6: enquiries and venue holds
  ok(isEventsEnquiry({ service: "Events" }) && isEventsEnquiry({ enquiryType: "event" }) && !isEventsEnquiry({ service: "rentals" }) && !isEventsEnquiry({}), "the website form's Events option is spotted");
  const ce = cleanEnquiry({ name: " Test Bride ", email: "BRIDE@example.test", eventType: "Wedding", eventDate: "2027-08", guests: "120", message: "Barn wedding" });
  ok("e" in ce && ce.e.eventType === "private" && ce.e.whenText === "August 2027" && ce.e.eventDate === null && ce.e.guests === 120 && ce.e.email === "bride@example.test", "a website wedding enquiry reads as a private event in August 2027 for 120");
  ok("error" in cleanEnquiry({ email: "x@example.test" }) && "error" in cleanEnquiry({ name: "x", email: "nope" }) && "e" in cleanEnquiry({ name: "x", eventType: "conference", eventDate: "2027-09-14" }) && cleanEnquiry({ name: "x", eventType: "Exhibition" }).e.eventType === "stand", "enquiries need a name and a real email; types and dates are read");
  ok(enquiryStatus({ seenAt: null, closedAt: null, eventRecordId: null }, { status: "draft" }).label === "New" && enquiryStatus({ seenAt: new Date(), closedAt: null, eventRecordId: null }, { status: "draft" }).label === "Draft quote" && enquiryStatus({ seenAt: new Date(), closedAt: null, eventRecordId: null }, { status: "sent" }).label === "Quote sent" && enquiryStatus({ seenAt: null, closedAt: null, eventRecordId: 3 }, { status: "accepted" }).label === "Event set up", "an enquiry's status reads like the mock-up");
  ok(holdEnds({ status: "held", expiresAt: "2027-03-04" }, "2027-03-01").label === "In 3 days" && holdEnds({ status: "held", expiresAt: "2027-03-11" }, "2027-03-01").label === "In 10 days" && holdEnds({ status: "confirmed", expiresAt: null }, "2027-03-01").label === "Confirmed" && holdEnds({ status: "held", expiresAt: "2027-02-27" }, "2027-03-01").label === "Ended 2 days ago" && holdEnds({ status: "held", expiresAt: "2027-03-04" }, "2027-03-01").tone === "bad", "hold ends read like the mock-up, red within 3 days");
  // Stage 2.7: proposal sections
  const st0 = starterSections({ venue: "Test Hotel", leadName: "Test Lead" });
  ok(st0.map(x => x.kind).join() === "cover,concept,venue,prices,cases,team,timeline,terms" && st0[3].options.map(o => o.name).join() === "Good,Better,Best" && st0[3].options[1].recommended && st0[5].team[0]?.role === "Events lead", "a proposal starts with the mock-up's sections and Good, Better, Best");
  ok(sectionChip({ ...st0[4], caseStudyIds: [1, 2, 3] }) === "3 from library" && sectionChip(st0[7]) === "From T&Cs" && sectionChip({ ...st0[0], status: "done" }) === "Done", "section chips read like the mock-up");
  ok(!sectionHasContent(st0[4]) && sectionHasContent(st0[3]) && sectionHasContent(st0[0]) && !sectionHasContent(starterSections({ venue: null, leadName: null })[2]), "empty sections are left out of what the client sees");
  // Stage 2.8: tracking and payments
  ok(cleanBeat({ visitor: "short" }, [], []) === null && cleanBeat({ visitor: "abcdefgh12", seconds: 999, sections: { s1: 20, nope: 5 }, options: { Good: -3, Best: 7 } }, ["s1"], ["Good", "Best"]).seconds === 120 && JSON.stringify(cleanBeat({ visitor: "abcdefgh12", sections: { s1: 20, nope: 5 }, options: { Good: -3, Best: 7 } }, ["s1"], ["Good", "Best"]).sections) === '{"s1":20}', "tracking beats are checked: a real browser id, at most 2 minutes, known sections and options only");
  const tsum = trackingSummary([{ seconds: 100, sections: { a: 60, b: 10 }, options: { Good: 5, Better: 20 } }, { seconds: 50, sections: { b: 40 }, options: { Better: 3 } }], [{ id: "a", title: "Concept" }, { id: "b", title: "Price options" }]);
  ok(tsum.opens === 2 && tsum.seconds === 150 && tsum.mostViewed === "Concept" && tsum.topOption === "Better" && timeSpent(40) === "40 s" && timeSpent(720) === "12 min" && timeSpent(3900) === "1 h 5 min", "Tracking: visits, time spent, most viewed section and option");
  const today = new Date("2026-12-19T10:00:00Z");
  const pay = acceptPayments(26000, 50, new Date("2027-11-05T12:00:00Z"), today);
  ok(pay.length === 2 && pay[0].amount === 13000 && pay[0].dueDate.toISOString().slice(0, 10) === "2026-12-19" && pay[1].amount === 13000 && pay[1].dueDate.toISOString().slice(0, 10) === "2027-10-08", "accepting: half on signing, the balance four weeks before the event");
  ok(acceptPayments(1000, 100, null, today).length === 1 && acceptPayments(1000, 30, new Date("2026-12-25T12:00:00Z"), today)[1].dueDate.toISOString().slice(0, 10) === "2026-12-19", "all on signing at 100%; never due before today");
  // Stage 3.1: run sheets
  ok(cleanTime("9:05") === "09:05" && cleanTime("0905") === "09:05" && cleanTime("13.30") === "13:30" && cleanTime("25:00") === null && cleanTime("soon") === null, "run sheet times read 9:05, 0905 and 13.30, and refuse 25:00");
  const crs = cleanRows([{ time: "13:30", what: "Act 1 on stage" }, { time: "", what: "", where: "" }, { time: "11:00", what: "Gates open", who: "All" }, { time: "11:00", what: "Second at eleven" }]);
  ok("rows" in crs && crs.rows.map(r => r.time + r.what).join("|") === "11:00Gates open|11:00Second at eleven|13:30Act 1 on stage", "lines sort into time order, blank lines dropped, same-time lines keep their order");
  ok("error" in cleanRows([{ time: "x", what: "y" }]) && "error" in cleanRows([{ time: "10:00" }]), "a line needs a real time and a what");
  ok("error" in cleanChannels([{ ch: 1, label: "a" }, { ch: 1, label: "b" }]) && "error" in cleanChannels([{ ch: 0, label: "a" }]) && JSON.stringify(cleanChannels([{ ch: 3, label: "Stage" }, { ch: 1, label: "Site" }]).channels) === '[{"ch":1,"label":"Site"},{"ch":3,"label":"Stage"}]', "radio channels: numbered once each, in order");
  ok("error" in cleanSiteContacts([{ contactId: 9 }], [1], []) && "error" in cleanSiteContacts([{ contactId: 1, radio: 4 }], [1], [1]) && cleanSiteContacts([{ contactId: 1, radio: 1 }, { contactId: 1 }], [1], [1]).siteContacts.length === 1, "site contacts come from the event's contacts, on its channels");
  const nn = nowAndNext(crs.rows, "12:00");
  ok(nn.now?.what === "Second at eleven" && nn.next?.what === "Act 1 on stage" && nowAndNext(crs.rows, "07:00").now === null, "now and next on a run sheet");
  // Stage 3.1b: by event type
  ok(typeParts("awards").parts[0] === "cues" && typeParts("conference").lineupLabel === "Speakers" && typeParts("stand").parts.join() === "artwork" && typeParts("outdoor").title === "Artists and stages", "the type decides the parts: awards cues, conference speakers, stand artwork, festival artists");
  const lu = cleanLineup([{ name: "Act 2", day: "2027-06-12", start: "15:00" }, { name: "Act 1", kind: "artist", day: "2027-06-12", stage: "Main stage", lineCheck: "1315", start: "13:30", end: "14:15" }, { name: "" }]);
  ok("lineup" in lu && lu.lineup.map(a => a.name).join() === "Act 1,Act 2" && lu.lineup[0].lineCheck === "13:15" && lu.lineup[1].kind === "other", "the line-up sorts by day and time, times read like 1315");
  ok("error" in cleanLineup([{ name: "X", start: "late" }]) && "error" in cleanLineup([{ name: "X", start: "14:00", end: "13:00" }]) && "lineup" in cleanLineup([{ name: "Late act", start: "23:30", end: "01:00" }]), "line-up times are real, off after on (past midnight is fine)");
  ok(actRows(lu.lineup[0]).map(r => r.time + " " + r.what).join("|") === "13:15 Act 1 line check|13:30 Act 1 on stage (to 14:15)", "an act becomes its line check and slot on the run sheet");
  ok("error" in cleanCues([{ ref: "LX 1" }]) && cleanCues([{ ref: "LX 1", cue: "House to half", dept: "LX" }, { ref: "", cue: "", script: "" }, { script: "Welcome, everyone", dept: "Nope" }]).cues.map(c => c.dept).join() === "LX,Other", "cues need something to do or a script; they keep the running order");
  ok("error" in cleanArtwork([{ item: "Banner", due: "soon" }]) && cleanArtwork([{ item: "Back wall", status: "proof" }]).artwork[0].status === "proof" && typeChase([{ slides: "awaited" }, { slides: "checked" }], [{ status: "proof" }, { status: "approved" }]).slides === 1, "artwork sign-off, and what's left to chase");
  // Stage 3.3: live issues
  const nowD = new Date("2027-06-12T12:00:00Z");
  ok("error" in cleanIssue({ text: "  " }) && cleanIssue({ text: "Bin full", place: "" }).place === null, "an issue needs saying what it is");
  ok(issueWhen("2027-06-12T11:20:00Z", nowD).toISOString() === "2027-06-12T11:20:00.000Z" && issueWhen("2027-06-10T11:20:00Z", nowD) === nowD && issueWhen("2027-06-12T14:00:00Z", nowD) === nowD && issueWhen("soon", nowD) === nowD, "a report sent later keeps the time it was made (within a day, never ahead)");
  ok(JSON.stringify(issueCounts([{ status: "open" }, { status: "action" }, { status: "done" }, { status: "open" }])) === '{"open":2,"action":1,"done":1}', "issue counts");
  // Stage 3.4: crew hours
  const H = 3600e3, t0 = Date.parse("2027-06-12T07:00:00Z");
  ok(workedMinutes(t0, t0 + 2.5 * H, 0) === 150 && workedMinutes(t0, null, t0 + H) === 60, "minutes from sign-in to sign-out (or now)");
  ok(breakDue(t0, [], t0 + 2.9 * H) === null && breakDue(t0, [], t0 + 3 * H)?.kind === "tea" && breakDue(t0, [{ kind: "tea", at: t0 + 3.1 * H }], t0 + 4 * H) === null, "a tea break is due at 3 h, until they've had a break");
  ok(breakDue(t0, [{ kind: "tea", at: t0 + 3 * H }], t0 + 5 * H)?.kind === "meal" && breakDue(t0, [{ kind: "meal", at: t0 + 5 * H }], t0 + 9.9 * H) === null && JSON.stringify(breakDue(t0, [{ kind: "meal", at: t0 + 5 * H }], t0 + 10 * H)) === '{"kind":"meal","n":2}', "a 1 h meal break every 5 h, counted from the last meal");
  ok(hoursCheck(13 * 60, null).label === "Over 12 h · max 14" && hoursCheck(14 * 60, { kind: "meal" }).tone === "bad" && hoursCheck(600, { kind: "meal" }).label === "Meal break due" && hoursCheck(200, null).label === "OK", "the check shows the worst: over 14, over 12, meal, tea, OK");
  ok(JSON.stringify(weekOf("2027-06-12")) === '{"from":"2027-06-07","to":"2027-06-13"}' && hm(780) === "13 h" && hm(605) === "10 h 05", "this week runs Monday to Sunday; hours read 13 h, 10 h 05");
  // Stage 3.5: weather
  const mo = { type: "FeatureCollection", features: [{ properties: { location: { name: "Test Park" }, timeSeries: [
    { time: "2027-06-11T00:00Z", midday10MWindSpeed: 3, midday10MWindGust: 8, midnight10MWindGust: 5, daySignificantWeatherCode: 1, dayMaxScreenTemperature: 21.6, dayProbabilityOfPrecipitation: 5 },
    { time: "2027-06-12T00:00Z", midday10MWindGust: 13.9, midnight10MWindGust: 9, daySignificantWeatherCode: 10, dayMaxScreenTemperature: 19.2, dayProbabilityOfPrecipitation: 60 },
    { time: "2027-06-13T00:00Z", midday10MWindGust: 15, midnight10MWindGust: 18.4, daySignificantWeatherCode: 7, dayMaxScreenTemperature: 17 },
    { time: "bad" }] } }] };
  const wx = readDaily(mo);
  ok(wx?.place === "Test Park" && wx.days.length === 3 && wx.days[0].gustMph === 18 && wx.days[2].gustMph === 41 && wx.days[1].rainPct === 60 && readDaily({}) === null, "the Met Office daily reply reads as one row a day, gusts in mph (higher of midday and midnight)");
  ok(forecastLabel(wx.days[0]) === "Sunny, 22°" && forecastLabel(wx.days[1]) === "Showers, 19°" && forecastLabel(wx.days[2]) === "Windy, 17°", "forecasts read Sunny, 22° / Showers, 19° / Windy, 17° like the mock-up");
  ok(windCheck(18, 38).label === "OK" && windCheck(31, 38).label === "Near limit" && windCheck(41, 38).tone === "bad" && windCheck(41, null).label === "No wind limit on file", "gusts against the lowest wind limit: OK, near (75%), over");
  const wrows = weatherRows(wx.days, [{ day: "2027-06-10", phase: "Build" }, { day: "2027-06-11", phase: "Live" }, { day: "2027-06-13", phase: "Live" }], 38);
  ok(wrows.length === 2 && wrows[0].gusts === "18 mph" && wrows[1].check.label === "Over limit", "only the event's days in the forecast show");
  ok(isStale(null) && isStale(new Date(Date.now() - 4 * 3600e3).toISOString()) && !isStale(new Date().toISOString()) && readSaved("nope") === null, "the saved forecast is refreshed after 3 hours");
  // Stage 3.6: dates and sites
  ok(JSON.stringify(readSite({ day: "2027-07-03", site: " Town A park ", postcode: "st1 1aa", crewNeeded: "12" }, true)) === '{"day":"2027-07-03","site":"Town A park","postcode":"ST1 1AA","crewNeeded":12}' && "error" in readSite({ site: "x" }, true) && "error" in readSite({ day: "2027-07-03", site: "" }, true) && "error" in readSite({ postcode: "nope" }, false) && "error" in readSite({ status: "maybe" }, false), "a date needs a day and a site; postcodes and crew numbers are checked");
  ok(siteCheck("confirmed", []).label === "Confirmed" && siteCheck("confirmed", [{ status: "granted" }, { status: "applied" }]).label === "Licence due" && siteCheck("pencilled", [{ status: "refused" }]).tone === "bad" && siteCheck("cancelled", [{ status: "to_apply" }]).label === "Cancelled", "status like the mock-up: Confirmed, Licence due, Pencilled, Cancelled");
  ok(crewLabel(12, null) === "12" && crewLabel(10, 12) === "10 of 12", "crew booked, against crew needed");
  ok(sitesLine([{ day: "2027-07-03", status: "confirmed" }, { day: "2027-07-24", status: "pencilled" }, { day: "2027-08-01", status: "cancelled" }]) === "2 dates · Jul 2027" && sitesLine([{ day: "2027-06-30", status: "confirmed" }, { day: "2027-07-03", status: "confirmed" }]) === "2 dates · Jun–Jul 2027" && sitesLine([]) === null, "the dates line reads like the mock-up's 4 dates · Jul 2027");
  ok(JSON.stringify(siteDays([{ day: "2027-07-10", site: "B", status: "confirmed" }, { day: "2027-07-03", site: "A", status: "pencilled" }, { day: "2027-07-17", site: "C", status: "cancelled" }])) === '[{"day":"2027-07-03","phase":"A"},{"day":"2027-07-10","phase":"B"}]', "a roadshow's run sheet days are its dates, named by site");
  // Stage 3.7: public info
  const pi0 = readInfo(null);
  ok(pi0.live === false && pi0.opening.status === "draft" && pi0.updates.length === 0 && readInfo({ faqs: { items: [{ q: "Q", a: "" }, { q: "Dogs?", a: "Guide dogs only" }] } }).faqs.items.length === 1, "public info starts off and in draft; half-written questions drop");
  ok("error" in patchPart(pi0, { part: "opening", status: "published" }, []) && "error" in patchPart(pi0, { part: "map", docId: 5 }, [1]) && "error" in patchPart(pi0, { part: "nope" }, []), "nothing is published empty, and the site map must be one of the event's documents");
  const pi1 = patchPart(patchPart(pi0, { part: "opening", text: "Fri–Sun, 11:00–22:00", status: "published" }, []).info, { part: "travel", text: "Park and ride from the station" }, []).info;
  const pv = publicView({ ...pi1, updates: [{ id: "a", at: "2027-06-11T09:00:00Z", text: "old" }, { id: "b", at: "2027-06-12T09:00:00Z", text: "new" }] });
  ok(pv.opening === "Fri–Sun, 11:00–22:00" && pv.travel === null && pv.updates[0].text === "new", "the public see published parts only, newest update first");
  ok(cardRows(pi1, null).map(r => `${r.title}: ${r.detail} (${r.status})`).join("|") === "Opening times: Fri–Sun, 11:00–22:00 (Published)|Site map: Not picked (Draft)|Getting there and parking: Park and ride from the station (Draft)|FAQs and accessibility: 0 questions (Draft)", "the card reads like the mock-up");
  // Stage 4.1: client funds
  ok(JSON.stringify(readCall({ label: "Call 1", amount: "£5,000" }, true)) === '{"label":"Call 1","amount":5000}' && "error" in readCall({ label: "x", amount: 0 }, true) && "error" in readCall({ amount: 5 }, true) && "error" in readPayment({ amount: 10 }, true) && readPayment({ kind: "refund", amount: 10 }, true).payee === "Refund to the client", "funds calls and payments are checked; a refund is to the client");
  ok(needsClient(1000.01, null) && !needsClient(1000, null) && !needsClient(5000, 10000) && !needsClient(5000, 0, "refund") && needsClient(1, 0), "over the event's limit (£1,000 unless set), the client approves; refunds don't need it");
  const fc = [{ status: "received", amount: 5000, receivedAmount: 4990, receivedAt: "2027-01-03T12:00:00Z", label: "Call 1", dueKind: "on_booking", dueDate: null }, { status: "sent", amount: 3000, receivedAmount: null, receivedAt: null, label: "Call 2", dueKind: "date", dueDate: "2027-03-01" }];
  const fp = [{ id: 1, status: "paid", amount: 1200, kind: "supplier", payee: "Staging Co", what: "deposit", reference: "S-1", paidAt: "2027-01-12T12:00:00Z", dueDate: null }, { id: 2, status: "paid", amount: 300, kind: "supplier", payee: "staging co", what: null, reference: null, paidAt: "2027-01-20T12:00:00Z", dueDate: null }, { id: 3, status: "client", amount: 2000, kind: "supplier", payee: "Power Co", what: null, reference: "P-9", paidAt: null, dueDate: null }, { id: 4, status: "rejected", amount: 999, kind: "supplier", payee: "X", what: null, reference: null, paidAt: null, dueDate: null }];
  const ft = fundTotals(fc, fp);
  ok(ft.received === 4990 && ft.paidOut === 1500 && ft.suppliersPaid === 1 && ft.held === 3490 && ft.committed === 2000 && ft.available === 1490, "received, paid out, held, committed and available add up (what actually came in counts)");
  ok(canPay(3490, 3490) && !canPay(3490, 3490.01), "nothing is paid unless the funds are held");
  const fs = fundStatement(fc, fp);
  ok(fs.length === 3 && fs[0].what === "Call 1 received" && fs[1].what === "Staging Co: deposit, inv S-1" && fs[2].balance === 3490, "the statement runs in date order with the balance");
  ok(payLabel({ status: "client", dueDate: null, paidAt: null }, "2027-03-01").label === "Client to approve" && payLabel({ status: "approved", dueDate: "2027-03-10", paidAt: null }, "2027-03-01").label === "Pay 10 Mar" && payLabel({ status: "approved", dueDate: "2027-06-01", paidAt: null }, "2027-03-01").label === "Due 1 Jun" && payLabel({ status: "approved", dueDate: "2027-02-01", paidAt: null }, "2027-03-01").tone === "bad", "supplier invoice status reads like the mock-up: Client to approve, Pay 10 Mar, Due 1 Jun");
  ok(reconciliation(ft, fp, false).outcome.label === "Unspent £1,490.00: refund to the client" && reconciliation({ ...ft, committed: 5000 }, fp, false).outcome.kind === "shortfall" && reconciliation(ft, fp, false).open === 1, "after the event: refund what's left, or call for the shortfall");
  ok(statementCsv([{ at: "2027-01-03T12:00:00Z", what: "=HYPERLINK(1)", in: 10, out: 0, balance: 10 }]).split("\n")[1] === "2027-01-03,'=HYPERLINK(1),10.00,,10.00", "the statement spreadsheet can't run formulas");
  // Stage 4.2: the client view
  ok("error" in readItem({ title: " " }) && readItem({ title: "Site plan v3", kind: "nope" }).kind === "signoff" && readItem({ title: "x", kind: "info" }).kind === "info", "something shared needs a name; it's to sign off unless said");
  ok(itemShow({ kind: "signoff", status: "open", createdAt: "2026-12-02T12:00:00Z", decidedAt: null }).line === "Shared 2 Dec" && itemShow({ kind: "signoff", status: "approved", createdAt: "2026-11-01T12:00:00Z", decidedAt: "2026-11-28T12:00:00Z" }).line === "Approved 28 Nov" && itemShow({ kind: "comment", status: "open", createdAt: "2026-12-02", decidedAt: null }).label === "Comment" && itemShow({ kind: "info", status: "open", createdAt: "2026-12-02", decidedAt: null }).label === "View", "the client's list reads like the mock-up: Shared 2 Dec · Sign off, Approved 28 Nov · Signed off, Comment, View");
  ok("error" in readDecision({ decision: "changes" }, "signoff") && readDecision({ decision: "approved" }, "signoff").status === "approved" && "error" in readDecision({}, "comment") && readDecision({}, "info").status === "seen", "asking for changes needs a comment; a comment needs words");
  ok("error" in readDates([{ label: "Final site plan", date: "soon" }]) && "error" in readDates([{ label: "x", date: "2027-03-01", time: "25:00" }]) && readDates([{ label: "", date: "" }, { label: "Gates open", date: "2027-06-11", time: "11:00" }]).dates.length === 1, "key dates are checked; empty rows are dropped");
  const kd = keyDates({ build: "2027-06-07T12:00:00Z", liveStart: "2027-06-11T12:00:00Z", derig: null }, [{ label: "Final site plan", date: "2027-03-01", time: null }, { label: "Gates open", date: "2027-06-11", time: "11:00" }], [{ what: "SAG meeting 1", dateKind: "on", date: "2027-02-09T12:00:00Z" }, { what: "Premises licence", dateKind: "by", date: "2027-01-01" }]);
  ok(kd.map(k => k.label).join("|") === "SAG meeting 1|Final site plan|Build starts|Gates open|Event opens" && kd[0].when === "Tue 9 Feb" && kd[3].when === "Fri 11 Jun, 11:00", "key dates: SAG meetings, the team's own and the build and opening, by date, like the mock-up");
  ok(JSON.stringify(clientFund({ received: 10, paidOut: 4, held: 6 })) === '{"paidIn":10,"spent":4,"balance":6}' && "error" in readAccess({ name: "x", email: "nope" }) && readAccess({ name: "Pat", email: " Pat@Venue.Test ", kind: "venue_planner" }).email === "pat@venue.test", "the client's fund in their words; people let in by email are checked");
  // Stage 4.3: fee still due at the build
  const fws = [{ amount: 1000, dueDate: "2027-05-01", paidAt: "2027-04-30" }, { amount: 2000, dueDate: "2027-06-01", paidAt: null, invoice: { status: "sent", paidAt: null } }, { amount: 500, dueDate: null, paidAt: null }, { amount: 800, dueDate: "2027-06-20", paidAt: null }, { amount: 300, dueDate: "2027-05-10", paidAt: null, invoice: { status: "paid" } }, { amount: 50, dueDate: "2027-05-10", paidAt: null, invoice: { status: "paid", voidedAt: "2027-05-11" } }];
  ok(stagePaid(fws[0]) && !stagePaid(fws[1]) && stagePaid(fws[4]) && !stagePaid(fws[5]) && dueByBuild(fws, "2027-06-07").map(x => x.amount).join(",") === "2000,500,50", "paid by hand or on a paid invoice counts; a voided invoice doesn't; due after the build isn't counted");
  const fwE = { status: "confirmed", build: "2027-06-07T12:00:00Z", end: "2027-06-15T12:00:00Z" };
  ok(feeWarning(fwE, fws, "2027-05-20") === null && feeWarning(fwE, fws, "2027-05-25").stage === "soon" && feeWarning(fwE, fws, "2027-05-25").send === null && feeWarning(fwE, fws, "2027-05-31").send === "week" && feeWarning(fwE, fws, "2027-06-07").send === "build" && feeWarning(fwE, fws, "2027-06-16") === null, "shown from two weeks before the build until it's over; sent a week before and on the build day");
  ok(feeWarning(fwE, fws, "2027-06-01").amount === 2550 && feeWarning(fwE, fws, "2027-06-01").text === "£2,550.00 of the event management fee is still to be paid before the build on Mon 7 Jun" && feeWarning({ ...fwE, status: "cancelled" }, fws, "2027-06-01") === null && feeWarning(fwE, [fws[0]], "2027-06-01") === null, "the warning says how much and when; none for cancelled or fully paid events");
  // Stage 4.4: income
  ok("error" in readSponsor({ name: "" }, true) && "error" in readSponsor({ name: "x", value: "lots" }, true) && readSponsor({ name: "Brewery", value: "£2,500" }, true).value === 2500 && "error" in readTrader({ name: "x", percent: 150 }, true) && "error" in readFundraise({ label: "" }, true) && readFundraise({ label: "Raffle", kind: "nope" }, true).kind === "donation", "sponsors, traders and fundraising are checked");
  ok(readTrader({ name: "x", paperwork: { hygiene: true, pli: "yes", bogus: true } }, true).paperwork === '{"hygiene":true}', "only real paperwork, ticked, is kept");
  ok(paperworkLine({ kind: "food", gas: true, paperwork: '{"hygiene":true,"pli":true,"ra":true}' }).text === "Gas cert missing" && paperworkLine({ kind: "bar", gas: false, paperwork: '{"pli":true,"licence":true,"ra":true}' }).text === "All in" && paperworkLine({ kind: "retail", gas: false, paperwork: null }).text === "Nothing in yet", "paperwork reads like the mock-up: Gas cert missing, All in");
  ok(traderFee({ fee: 600, percent: 10 }) === "£600 + 10%" && traderFee({ fee: 450, percent: null }) === "£450" && traderFee({ fee: null, percent: 12 }) === "12% of takings", "trader fees: a fee, a share or both");
  ok(sponsorShow({ status: "agreed", logoStatus: "to_approve" }).label === "Logo to approve" && sponsorShow({ status: "invoiced", logoStatus: "approved" }).label === "Invoiced" && sponsorShow({ status: "lost", logoStatus: "to_approve" }).label === "Lost", "a sponsor's logo waiting shows first, as in the mock-up");
  const inTot = incomeTotals([{ status: "agreed", value: 2000 }, { status: "paid", value: 1000 }, { status: "talking", value: 9000 }, { status: "lost", value: 500 }], [{ status: "confirmed", fee: 450 }, { status: "applied", fee: 300 }, { status: "paid", fee: 200 }], [{ amount: 300, paid: true }, { amount: 150, paid: false }], 1000);
  ok(inTot.sponsors === 3000 && inTot.sponsorsPaid === 1000 && inTot.traders === 650 && inTot.raised === 450 && inTot.toCollect === 150 && inTot.toTarget === 550, "income totals: agreed sponsors, confirmed traders, raised against the target");
  ok(fundraiseByKind([{ kind: "raffle", amount: 120 }, { kind: "auction", amount: 400 }, { kind: "raffle", amount: 30 }]).map(k => `${k.label}:${k.amount}`).join(",") === "Raffle:150,Auction:400", "fundraising adds up by kind");
  // Stage 4.5: wrap-up
  ok("error" in patchWrap(readWrapJson(null), { clientScore: 11 }) && "error" in patchWrap(readWrapJson(null), { photosLink: "javascript:x" }) && patchWrap(readWrapJson("{bad"), { clientScore: "8", wentWell: " Great " }).wentWell === "Great", "the debrief is checked (score 0 to 10, a real link)");
  ok("error" in readRating({ name: "x", score: 6 }) && "error" in readRating({ name: "", score: 3 }) && "error" in readRating({ name: "x", score: 3.3 }) && readRating({ name: "Crew", kind: "crew", score: 4.5 }).score === 4.5, "ratings are 1 to 5, halves allowed");
  const wrB0 = budgetRows([{ name: "Staging", allocation: 10000, net: 9500 }, { name: "Power", allocation: 3000, net: 3400 }]);
  ok(wrB0.rows[1].diff === 400 && wrB0.budget === 13000 && wrB0.actual === 12900, "budget against actual, per department");
  ok(wrapMargin(20000, 1000, 12900).pct === 38.6 && wrapMargin(null, 0, 500).pct === null, "the margin is the fee plus agreed extras against actual");
  const wrX0 = wrapExtras([{ id: 1, kind: "variation", status: "signed", amount: 500, title: "A" }, { id: 2, kind: "variation", status: "sent", amount: 900, title: "B" }, { id: 3, kind: "contract", status: "signed", amount: null, title: "C" }, { id: 4, kind: "variation", status: "signed", amount: -100, title: "D" }], [{ id: 1 }]);
  ok(wrX0.items.length === 2 && wrX0.total === 400 && wrX0.toSend.length === 1 && wrX0.toSend[0].id === 4, "only signed variations are agreed extras; ones already sent aren't sent twice");
  ok(feeLine([{ amount: 5000, paid: true, paidAt: "2027-05-01" }], "2027-06-07").text === "Paid in full before build" && feeLine([{ amount: 5000, paid: false, paidAt: null }], "2027-06-07").tone === "bad" && feeLine([], null).tone === "warn", "the fee line of the final account");
  ok(closeBlockers(readWrapJson(null), { toSend: [1] }, "wrap").length === 2 && closeBlockers({ ...readWrapJson(null), clientScore: 9 }, { toSend: [] }, "live").length === 0, "an event closes once it has a client score and its extras are with Finance");
  ok(nextYear("2027-06-12T00:00:00Z") === "2028-06-10" && new Date(nextYear("2027-06-12")).getUTCDay() === new Date("2027-06-12").getUTCDay(), "re-booking keeps the same weekdays next year");
  // Stage 5.1: dashboard
  const dbE = (o) => ({ id: 1, eventType: "outdoor", status: "closed", value: 10000, marginTarget: 30, closeMargin: 35, clientScore: 9, rebooked: true, client: "A", lead: "Sam", ...o });
  const dbD = dashboard([dbE({}), dbE({ id: 2, eventType: "awards", value: 6000, closeMargin: 25, clientScore: 7, rebooked: false, client: "B" }), dbE({ id: 3, status: "confirmed", value: 4000, closeMargin: null, clientScore: null, rebooked: false, lead: null }), dbE({ id: 4, status: "pencilled", value: 99999 }), dbE({ id: 5, status: "cancelled", value: 99999 })], 50000);
  ok(dbD.revenue === 20000 && dbD.toTarget === 30000 && dbD.margin === 30 && dbD.marginFrom === 2 && dbD.score === 8 && dbD.rebooked === 50, "dashboard: confirmed revenue against target, margin from closed events, score, re-booked share");
  ok(dbD.byType.find(t => t.key === "outdoor").revenue === 14000 && dbD.byType.find(t => t.key === "stand").events === 0 && dbD.byClient[0].name === "A" && dbD.byLead.some(l => l.name === "No events lead" && l.revenue === 4000), "dashboard: by type, client and events lead");
  // Stage 5.2: alerts
  const alK = overdueItems([{ id: 1, title: "Book medics", weeks: 4, dueDate: null, doneAt: null }, { id: 2, title: "Done one", weeks: 8, dueDate: null, doneAt: "2027-01-01" }, { id: 3, title: "Own date", weeks: 0, dueDate: "2027-06-01", doneAt: null }, { id: 4, title: "Later", weeks: 1, dueDate: null, doneAt: null }], "2027-06-07", "2027-05-20");
  ok(alK.map(x => x.key).join(",") === "check:1", "overdue: past its date (own date or counted back from the build) and not done");
  ok(waitingTooLong([{ id: 7, payee: "P", amount: 1, status: "client", createdAt: "2027-05-17T10:00:00Z" }, { id: 8, payee: "Q", amount: 1, status: "client", createdAt: "2027-05-19T10:00:00Z" }, { id: 9, payee: "R", amount: 1, status: "approved", createdAt: "2027-01-01" }], "2027-05-20").map(x => x.key).join(",") === "wait:7", "an invoice waits on the client two days before the nudge");
  const alC = [{ id: 5, name: "Staging Co", certs: [{ kind: "Public liability", receivedAt: null, expiresAt: null }], insuranceExpiry: null, insuranceCover: null }, { id: 6, name: "Power Ltd", certs: [{ kind: "Gas safe", receivedAt: "2027-01-01", expiresAt: "2028-01-01" }], insuranceExpiry: null, insuranceCover: null }];
  ok(certProblems("2027-06-07", "2027-06-15", alC, "2027-04-01").length === 0 && certProblems("2027-06-07", "2027-06-15", alC, "2027-05-20").map(x => x.name).join() === "Staging Co" && certProblems("2027-06-07", "2027-06-15", alC, "2027-06-20").length === 0, "certificates: checked from three weeks before the build until the de-rig");
  ok(unsent([{ key: "a" }, { key: "b" }], new Set(["a"])).length === 1 && listLine(["a", "b", "c", "d", "e"]) === "a, b, c and 2 more", "each alert goes once; long lists are shortened");
  // Stage 5.3: Ask Claude
  ok("error" in readAsk({ task: "nope" }) && "error" in readAsk({ task: "ask", question: "  " }) && readAsk({ task: "emp" }).question === null && readAsk({ task: "ask", question: "Who is the medic?" }).question === "Who is the medic?", "Ask Claude: a real job, and a question when asking");
  ok(claudePrompt("ask", "- x", "Q?").includes("Question: Q?") && !claudePrompt("emp", "- x").includes("Question:") && claudePrompt("ra", "F").includes("1–25"), "each job has its own instructions; questions go with asks only");
  ok(factText([{ title: "Event", lines: ["A", null, "", false] }, { title: "Empty", lines: [null] }]) === "Event:\n- A" && factText([{ title: "Big", lines: ["x".repeat(500)] }], 100).endsWith("[facts cut short]"), "facts skip empties and are capped");
  ok(Object.keys(CLAUDE_TASKS).length === 6, "six Ask Claude jobs");
  ok("error" in cleanSections([{ kind: "nope" }]) && "error" in cleanSections("x") && cleanSections([{ kind: "prices", options: [{ name: "Good", price: "-5", items: ["a", ""] }] }]).sections[0].options[0].price === null && cleanSections([{ kind: "prices", options: [{ name: "Good", price: "-5", items: ["a", ""] }] }]).sections[0].options[0].items.length === 1, "sections are checked: real kinds only, no negative prices, empty lines dropped");
  ok(proposalGaps(st0).includes("Price every option") && proposalGaps(st0).includes("Write the concept") && proposalGaps(st0.map(x => ({ ...x, status: "done", body: x.kind === "concept" ? "A warm evening" : x.body, options: x.options.map(o => ({ ...o, price: 1000 })) }))).length === 0, "Before it goes lists what's missing, and nothing once it's ready");
  ok(bookingStatus({ status: "to_book", purchaseOrderId: null, quotes: 0 }).label === "To book" && bookingStatus({ status: "to_book", purchaseOrderId: null, quotes: 1 }).label === "Quote in" && bookingStatus({ status: "to_book", purchaseOrderId: 5, quotes: 2 }).label === "Booked" && bookingStatus({ status: "cancelled", purchaseOrderId: 5, quotes: 0 }).label === "Cancelled", "bookings read like the mock-up: to book, quote in, booked");
  // Power plan, passes and supplier schedule rules (stage 2.2)
  ok(cleanPower({ generators: " 2 x 100 kVA ", fuel: 5, extra: "x" }).generators === "2 x 100 kVA" && cleanPower({ fuel: 5 }).fuel === "" && !("extra" in cleanPower({ extra: 1 })), "the power plan keeps its own text fields only");
  const pz = cleanPasses({ groups: [{ group: "Crew", count: "16", access: "All areas" }, { group: "", count: 3 }, { group: "Artists", count: -2 }], issuedWith: "nonsense" });
  ok(pz.groups.length === 2 && pz.groups[0].count === 16 && pz.groups[1].count === null && pz.issuedWith === "wristbands" && passTotal(pz) === 16, "passes: groups need a name, counts are whole and not negative, wristbands by default");
  const sch = supplierSchedule([{ what: "Stage", supplier: "A", arriveAt: "2027-06-07T06:00:00Z", leaveAt: "2027-06-14T10:00:00Z" }, { what: "Loos", supplier: null, arriveAt: "2027-06-08T09:00:00Z", leaveAt: null, cancelled: true }], [{ departureAt: "2027-06-07T05:00:00Z", cargo: null, company: "Night Run" }]);
  ok(sch.length === 3 && sch[0].kind === "haulage" && sch[0].what === "Haulage" && sch[1].kind === "arrive" && sch[2].kind === "leave", "the supplier schedule runs in time order, without cancelled bookings");
  ok(planHeadcount({ roles: [{ id: "a" }, { id: "b" }], days: [{ id: "1" }, { id: "2" }], cells: { "a:1": { count: 2 }, "a:2": { count: 4 }, "b:2": { count: 1 } } }) === 5, "crew needed from a crew booking: the busiest day of each role");
  // Safety and licensing rules (stage 2.3)
  ok(empTemplate("outdoor").some(p => p.key === "traffic") && !empTemplate("conference").some(p => p.key === "traffic") && empTemplate("awards").length === 8, "the EMP template: traffic and road closures only for events outdoors");
  const emp1 = cleanEmp([{ key: "fire", title: "Fire plan", status: "draft" }, { key: "fire", title: "Own part", status: "bogus" }, { title: "" }], "outdoor");
  ok(emp1.length === 2 && emp1[1].key !== "fire" && emp1[1].status === "to_write" && cleanEmp(null, "awards").length === 8, "a saved EMP keeps its parts, keys stay unique, unknown statuses read To write");
  const auto0 = { ras: { count: 12, signed: false }, methods: 0, wind: { mph: 38, supplier: "Marquee Co" }, numbersSet: true };
  ok(empLabel({ key: "ras", title: "", status: "to_write", note: "" }, auto0).label === "12 RAs" && empLabel({ key: "weather", title: "", status: "to_write", note: "" }, auto0).label === "Lowest wind limit 38 mph (Marquee Co)" && empLabel({ key: "numbers", title: "", status: "to_write", note: "" }, auto0).label === "Numbers set" && empLabel({ key: "fire", title: "", status: "draft", note: "" }, auto0).label === "Draft", "EMP rows read from the H&S pack, wind limits and numbers like the mock-up");
  ok(cleanNumbers({ capacity: "5000", medical: -1, security: "12.4" }).capacity === 5000 && cleanNumbers({ medical: -1 }).medical === null && cleanNumbers({ security: "12.4" }).security === 12, "numbers per day are whole and not negative");
  ok(licenceWhen("applied", "2026-11-20T12:00:00Z") === "applied 20 Nov" && licenceWhen("by", "2027-03-01T12:00:00Z") === "by 1 Mar" && licenceWhen("on", "2027-02-09T12:00:00Z") === "Tue 9 Feb", "licence dates read like the mock-up");
  ok("error" in readLicence({}, true) && "error" in readLicence({ what: "x", status: "nope" }, true) && !("error" in readLicence({ what: "SAG meeting 1", dateKind: "on", date: "2027-02-09", status: "booked" }, true)), "a licence needs a name and a known status");
  // Countdown checklist rules (stage 1.5)
  ok(checklistDue("2027-06-07", 12, null)?.toISOString().startsWith("2027-03-15") && checklistDue("2027-06-07", 12, "2027-03-20")?.toISOString().startsWith("2027-03-20") && checklistDue(null, 4, null) === null, "a checklist date counts back from the build, unless it has its own date");
  ok(checklistStatus("2027-03-15", null, "2027-03-18").label === "3 days late" && checklistStatus("2027-03-29", null, "2027-03-24").label === "Due in 5 days" && checklistStatus("2027-04-12", null, "2027-03-24").label === "To do" && checklistStatus("2027-03-15", "2027-03-10", "2027-03-18").label === "Done", "late, due in N days, to do and done read like the mock-up");
  ok(checklistOwner("Events lead", "Sam", []) === "Sam" && checklistOwner("Site manager", "Sam", [{ role: "Site manager", name: "Alex" }]) === "Alex" && checklistOwner("PM", "Sam", [{ role: "PM" }]) === null, "an item's who fills in with the events lead or the person in that team role");
  ok(cleanTemplateItems([{ weeks: 2, title: "B" }, { weeks: 8, title: "A", who: "PM" }, { weeks: 200, title: "too far" }, { weeks: 3, title: " " }]).map(i => i.title).join() === "A,B", "template items are tidied and sorted furthest out first");

  const savedSettings = await db.setting.findMany({ where: { key: { in: ["events.rules", "events.targets", "events.psgInsurance"] } } });
  const termsBefore = (await db.eventTerms.aggregate({ _max: { version: true } }))._max.version ?? 0;
  try {
    const m = await login(member.email), f = await login(freelancer.email), a = await login(admin.email);

    // ── Who gets Events ────────────────────────────────────────────────────────
    await check("member", "no Events tick: list refused", m("/api/event-records"), 403);
    await check("freelancer", "no Events tick at all", f("/api/event-records"), 403);
    await setPerms(member, { modules: ["productions", "events"], allProductions: false, eventsRole: "lead" });
    const m2 = await login(member.email);
    await check("member", "events lead: list", m2("/api/event-records"), 200);

    // ── New event ──────────────────────────────────────────────────────────────
    let r = await m2("/api/event-records", { method: "POST", body: JSON.stringify({ name: "Test Festival", eventType: "outdoor" , buildStart: "2027-06-11", liveStart: "2027-06-07" }) });
    ok(r.status === 400, "dates the wrong way round are refused");
    r = await m2("/api/event-records", { method: "POST", body: JSON.stringify({ eventType: "outdoor" }) });
    ok(r.status === 400, "an event needs a name");
    r = await m2("/api/event-records", { method: "POST", body: JSON.stringify({ name: "Test Summer Festival", eventType: "outdoor", status: "confirmed", clientType: "business", site: "Test Park, Hanley", buildStart: "2027-06-07", liveStart: "2027-06-11", liveEnd: "2027-06-13", derigEnd: "2027-06-15", value: "25000", capacity: "5000" }) });
    const ev = await r.json();
    if (ev.id) made.push(ev.id);
    ok(r.status === 201 && /^EV-27-\d{3}$/.test(ev.number ?? ""), `New event sets it up with its number (${ev.number})`);
    const rec = await db.eventRecord.findUnique({ where: { id: ev.id }, include: { production: { include: { team: true } } } });
    ok(rec?.production.eventOnly === true && rec.production.type === "Event" && rec.production.startDate?.toISOString().startsWith("2027-06-07") && rec.production.endDate?.toISOString().startsWith("2027-06-15"), "it sits on a production row (build to de-rig), kept out of Productions");
    ok(rec?.production.team.some(t => t.userId === member.id) && rec?.eventsLeadId === member.id, "the person who set it up is on its team, as events lead");

    // ── The list and the event ────────────────────────────────────────────────
    const list = await (await m2("/api/event-records?year=2027")).json();
    const row = list.events?.find(e => e.id === ev.id);
    ok(row && row.place === "Test Park, Hanley" && row.value === 25000 && list.figures.confirmed >= 1 && list.figures.revenue >= 25000, "it's on the list, counted in the year's confirmed events and revenue");
    ok(list.months?.length === 7, "Coming up shows seven months");
    await check("member", "open the event", m2(`/api/event-records/${ev.id}`), 200);
    const sum = await (await m2(`/api/event-records/${ev.id}/summary`)).json();
    const sk = (sum.groups ?? []).flatMap(g => g.sections.map(s => s.key));
    ok(sk.includes("overview") && sk.includes("budget") && sk.includes("contacts") && sk.includes("funds") && sk.includes("income") && sk.includes("wrap") && !sk.includes("guests"), "its section menu shows the built sections an events lead sees (Client funds 4.1, Income 4.4, Wrap-up 4.5)");
    await check("member", "the event's page", m2(`/events/${ev.id}`), 200);
    await check("member", "All events page", m2("/events"), 200);

    // Kept out of Productions until PSG manage it
    const prods = await (await m2("/api/productions")).json();
    ok(Array.isArray(prods) && !prods.some(p => p.id === rec.productionId), "the event's production isn't in the Productions list");
    r = await m2(`/productions/${rec.productionId}`);
    ok(r.status >= 300 && r.status < 400 && (r.headers.get("location") ?? "").includes(`/events/${ev.id}`), "opening its production goes to the event");
    await check("member", "shared contacts section", m2(`/api/productions/${rec.productionId}/contacts`), 200);

    // ── Edit ───────────────────────────────────────────────────────────────────
    r = await m2(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ name: "Test Summer Festival 2027", liveEnd: "2027-06-20" }) });
    ok(r.status === 400, "an edit that puts the live dates past the de-rig is refused");
    r = await m2(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ name: "Test Summer Festival 2027", status: "live" }) });
    const ed = await r.json();
    ok(r.status === 200 && ed.production?.name === "Test Summer Festival 2027" && ed.status === "live", "Edit changes the name and status");

    // ── Stage 1.2: Overview, Team box, Production managed by PSG ───────────────
    r = await m2(`/api/event-records/${ev.id}/overview`);
    const ov = await r.json();
    ok(r.status === 200 && Array.isArray(ov.days) && ov.days.length === 9 && Array.isArray(ov.crewClashes) && Array.isArray(ov.stockClashes), "the Overview's week and clash lists");
    ok(Array.isArray(ed.teamRoles) && ed.teamRoles.some(t => t.role === "Site manager"), "a new event starts with the mock-up's team rows");
    r = await m2(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ teamRoles: [{ role: "Site manager", name: "Sam", status: "set" }, { role: "Crew (build)", needed: 16, booked: 12 }] }) });
    const tm = await r.json();
    ok(r.status === 200 && tm.teamRoles.length === 2 && tm.teamRoles[1].needed === 16, "Edit team saves the rows");
    await check("member", "a team row with no role is refused", m2(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ teamRoles: [{ role: " " }] }) }), 400);
    r = await m2(`/api/event-records/${ev.id}/pm`, { method: "PUT", body: JSON.stringify({ on: true, productionManager: "Pat PM" }) });
    const pm = await r.json();
    const linked = await db.production.findUnique({ where: { id: rec.productionId }, select: { eventOnly: true, productionManager: true } });
    ok(r.status === 200 && pm.pmManaged === true && !!pm.pmOnAt && linked.eventOnly === false && linked.productionManager === "Pat PM", "ticking Production managed by PSG puts it in Productions, with its PM");
    const prods2 = await (await m2("/api/productions")).json();
    ok(prods2.some(p => p.id === rec.productionId), "…so it's in the Productions list");
    r = await m2(`/productions/${rec.productionId}`);
    const html = await r.text();
    ok(r.status === 200 && html.includes("Linked to an event") && html.includes(`/events/${ev.id}`), "its production page says it's linked to the event, with a way back");
    await check("admin", "deleting the production of an event is refused (it would take the event too)", a(`/api/productions/${rec.productionId}`, { method: "DELETE" }), 409);
    r = await m2(`/api/event-records/${ev.id}/pm`, { method: "PUT", body: JSON.stringify({ on: false }) });
    const back = await db.production.findUnique({ where: { id: rec.productionId }, select: { eventOnly: true } });
    ok(r.status === 200 && back.eventOnly === true && (await db.eventRecord.count({ where: { id: ev.id } })) === 1, "unticking takes it out of Productions again; nothing is deleted");

    // ── Stage 1.3: event management fee ───────────────────────────────────────
    r = await m2(`/api/event-records/${ev.id}/fee`);
    let fee = await r.json();
    ok(r.status === 200 && fee.feeType === null && fee.canEdit === true && fee.stages.length === 0, "the fee starts unset, and the events lead can set it");
    await check("member", "payments that don't add up to the fee are refused", m2(`/api/event-records/${ev.id}/fee`, { method: "PUT", body: JSON.stringify({ feeType: "set", fee: 10000, stages: [{ label: "On booking", amount: 4000, dueDate: "2027-01-04" }] }) }), 400);
    r = await m2(`/api/event-records/${ev.id}/fee`, { method: "PUT", body: JSON.stringify({ feeType: "set", fee: 10000, stages: [{ label: "On booking", amount: 5000, dueDate: "2027-01-04" }, { label: "Before build", amount: 5000, dueDate: "2027-05-24" }] }) });
    fee = await r.json();
    ok(r.status === 200 && fee.feeType === "set" && fee.stages.length === 2, "a set fee in two payments is saved");
    const evStages = await db.feeStage.findMany({ where: { productionId: rec.productionId } });
    ok(evStages.length === 2 && evStages.every(x => x.kind === "event"), "the payments are event management fee stages on its production");
    // The PM fee (Finance) keeps to its own stages
    r = await a(`/api/productions/${rec.productionId}/fee`, { method: "PUT", body: JSON.stringify({ pmFee: 3000, stages: [{ label: "Deposit", amount: 3000, dueDate: "2027-02-01" }] }) });
    const pmFee = await r.json();
    const afterPm = await db.feeStage.findMany({ where: { productionId: rec.productionId } });
    ok(r.status === 200 && pmFee.stages.length === 1 && afterPm.filter(x => x.kind === "event").length === 2 && afterPm.filter(x => x.kind === "pm").length === 1, "saving the PM fee leaves the event management payments alone");
    // Finance › Production Management lists them and makes the invoices, coded 4002
    const client = (await db.client.findFirst({ select: { id: true } })) ?? (made.client = await db.client.create({ data: { name: "Test Events Client", type: "corporate" }, select: { id: true } }));
    await db.production.update({ where: { id: rec.productionId }, data: { bdClientId: client.id } });
    r = await a("/api/finance/pm-billing");
    const bill = (await r.json()).shows?.find(x => x.id === rec.productionId);
    ok(r.status === 200 && bill?.event?.id === ev.id && bill.stages.filter(x => x.kind === "event").length === 2, "Finance › Production Management lists the event's payments, marked as an event");
    r = await a("/api/finance/pm-billing", { method: "POST", body: JSON.stringify({ action: "stages", productionId: rec.productionId, stageIds: evStages.map(x => x.id) }) });
    const inv = await db.companyInvoice.findFirst({ where: { productionId: rec.productionId, description: { contains: "event management fee" } }, include: { lines: true } });
    ok(r.status === 200 && (await r.json()).made === 2 && inv?.lines?.[0]?.nominalCode === "4002", "Make the invoices: drafts for the event management payments, coded 4002 Event management");
    await check("member", "a payment on an invoice can't be changed here", m2(`/api/event-records/${ev.id}/fee`, { method: "PUT", body: JSON.stringify({ feeType: "set", fee: 10000, stages: [{ id: evStages[0].id, label: "On booking", amount: 6000, dueDate: "2027-01-04" }, { id: evStages[1].id, label: "Before build", amount: 4000, dueDate: "2027-05-24" }] }) }), 400);
    await check("member", "…nor the fee cleared", m2(`/api/event-records/${ev.id}/fee`, { method: "PUT", body: JSON.stringify({ feeType: null }) }), 400);
    await m2(`/api/event-records/${ev.id}/pm`, { method: "PUT", body: JSON.stringify({ on: true }) });
    r = await m2(`/api/event-records/${ev.id}/fee`);
    fee = await r.json();
    ok(fee.stages.every(x => x.invoice) && fee.pm?.fee === 3000 && fee.pm.toInvoice === 3000, "the event shows its raised payments, and the PM fee card (fee, paid, to invoice)");
    await m2(`/api/event-records/${ev.id}/pm`, { method: "PUT", body: JSON.stringify({ on: false }) });
    // A weekly fee: payments worked out from the weeks; those beyond the next two weeks wait
    const ev2 = (await (await m2("/api/event-records", { method: "POST", body: JSON.stringify({ name: "Test weekly fee event", eventType: "conference" }) })).json()).id;
    if (ev2) made.push(ev2);
    const startW = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10), endW = new Date(Date.now() + 70 * 86_400_000).toISOString().slice(0, 10);
    r = await m2(`/api/event-records/${ev2}/fee`, { method: "PUT", body: JSON.stringify({ feeType: "weekly", feeWeekly: 800, feeEvery: 2, feeInAdvance: true, feeFrom: startW, feeTo: endW }) });
    const wk2 = await r.json();
    ok(r.status === 200 && wk2.stages.length === 6 && wk2.stages[0].amount === 1600, "a weekly fee saves an invoice every 2 weeks");
    const rec2 = await db.eventRecord.findUnique({ where: { id: ev2 }, select: { productionId: true } });
    const bill2 = (await (await a("/api/finance/pm-billing")).json()).shows?.find(x => x.id === rec2.productionId);
    ok(bill2 && bill2.stages.filter(x => x.later).length === 4 && !bill2.stages[0].later && !bill2.stages[1].later, "Finance: only the weekly fee invoices due in the next two weeks are ready to make");
    await check("member", "a weekly fee with no weeks is refused", m2(`/api/event-records/${ev.id}/fee`, { method: "PUT", body: JSON.stringify({ feeType: "weekly", feeWeekly: 1000, feeEvery: 2 }) }), 400);

    // ── Stage 1.5: the countdown checklist and its templates ──────────────────
    let cl = await (await m2(`/api/event-records/${ev.id}/checklist`)).json();
    const site = cl.items?.find(i => i.title === "Final site plan to client");
    ok(cl.template === "Outdoor template" && cl.items?.length === 8 && site?.due?.startsWith("2027-03-15"), "a new outdoor event starts from the Outdoor template, dates counted back from the build");
    const leadName = (await db.user.findUnique({ where: { id: member.id }, select: { name: true } })).name;
    ok(cl.items?.find(i => i.title === "Site booked, licence applied")?.owner === leadName, "the events lead's items fall to the events lead");
    r = await m2(`/api/event-records/${ev.id}/checklist/${site.id}`, { method: "PUT", body: JSON.stringify({ done: true }) });
    cl = await r.json();
    ok(r.status === 200 && cl.items.find(i => i.id === site.id)?.status.label === "Done", "tick an item off");
    r = await m2(`/api/event-records/${ev.id}/checklist`, { method: "POST", body: JSON.stringify({ weeks: 3, title: "Test toilets ordered", who: "PM" }) });
    cl = await r.json();
    const added = cl.items?.find(i => i.title === "Test toilets ordered");
    ok(r.status === 201 && added?.due?.startsWith("2027-05-17"), "add an item, 3 weeks out");
    await check("member", "an item needs a title", m2(`/api/event-records/${ev.id}/checklist`, { method: "POST", body: JSON.stringify({ weeks: 3 }) }), 400);
    r = await m2(`/api/event-records/${ev.id}/checklist/${added.id}`, { method: "PUT", body: JSON.stringify({ dueDate: "2027-05-20" }) });
    ok((await r.json()).items.find(i => i.id === added.id)?.due?.startsWith("2027-05-20"), "an item can have its own date");
    const std = await db.eventChecklistTemplate.findFirst({ where: { name: "Standard template" } });
    r = await m2(`/api/event-records/${ev.id}/checklist`, { method: "POST", body: JSON.stringify({ templateId: std.id }) });
    cl = await r.json();
    ok(r.status === 201 && cl.items.filter(i => i.title === "All suppliers booked, POs raised").length === 1 && cl.items.length === 9 + 4, "adding a template adds only the items not already there");
    // Templates (Set up)
    const tl = await (await m2("/api/event-records/templates")).json();
    ok(tl.canEdit === true && tl.templates.some(t => t.name === "Outdoor template" && t.items.length === 8), "Set up lists the templates; an events lead can change them");
    r = await m2("/api/event-records/templates", { method: "POST", body: JSON.stringify({ name: "Test awards template", eventType: "awards", items: [{ weeks: 10, title: "Test trophies ordered", who: "Events lead" }, { weeks: 2, title: "Test seating plan out" }] }) });
    const tt = await r.json();
    ok(r.status === 201 && tt.items.length === 2, "make a template for awards dinners");
    await check("member", "a template needs a real type", m2("/api/event-records/templates", { method: "POST", body: JSON.stringify({ name: "x", eventType: "boat" }) }), 400);
    r = await m2("/api/event-records", { method: "POST", body: JSON.stringify({ name: "Test Awards Checklist", eventType: "awards", buildStart: "2027-09-01", liveStart: "2027-09-02" }) });
    const aw = await r.json();
    if (aw.id) made.push(aw.id);
    cl = await (await m2(`/api/event-records/${aw.id}/checklist`)).json();
    ok(cl.template === "Test awards template" && cl.items.length === 2, "a new awards dinner starts from the awards template");
    r = await m2(`/api/event-records/${aw.id}/copy`, { method: "POST", body: JSON.stringify({ liveStart: "2028-09-02" }) });
    const awc = await r.json();
    if (awc.id) made.push(awc.id);
    cl = await (await m2(`/api/event-records/${awc.id}/checklist`)).json();
    ok(cl.items.length === 2 && cl.items.every(i => !i.doneAt), "a copied event brings the checklist across, nothing ticked");
    r = await m2(`/api/event-records/templates/${tt.id}`, { method: "PUT", body: JSON.stringify({ name: "Test awards template", eventType: "awards", items: [{ weeks: 10, title: "Only this" }] }) });
    ok(r.status === 200 && (await r.json()).items.length === 1, "change a template");
    cl = await (await m2(`/api/event-records/${aw.id}/checklist`)).json();
    ok(cl.items.length === 2, "…which leaves checklists already made as they are");
    r = await m2(`/api/event-records/${ev.id}/checklist/${added.id}`, { method: "DELETE" });
    ok(r.status === 200 && !(await r.json()).items.some(i => i.id === added.id), "remove an item");
    await check("member", "remove a template", m2(`/api/event-records/templates/${tt.id}`, { method: "DELETE" }), 200);

    // ── Stage 1.5b: Set up — sections per type, who sees what, the target; Home and BD ──
    let st = await (await m2("/api/event-records/settings")).json();
    ok(st.canEditTypes === true && st.canEditAccess === false && st.typeSections.guests?.awards === true && st.roleSections.pm && !st.roleSections.pm.includes("funds"), "Set up shows the sections per type and who sees what; an events lead can change the sections, not the access");
    r = await m2("/api/event-records/settings", { method: "PUT", body: JSON.stringify({ typeSections: { ...st.typeSections, accommodation: { ...st.typeSections.accommodation, outdoor: false } } }) });
    ok(r.status === 200 && (await r.json()).typeSections.accommodation.outdoor === false, "an events lead turns Accommodation off for outdoor events");
    let menu = (await (await m2(`/api/event-records/${ev.id}/summary`)).json()).groups.flatMap(g => g.sections.map(x => x.key));
    ok(!menu.includes("accommodation") && menu.includes("crew"), "…and it leaves an outdoor event's menu");
    await m2("/api/event-records/settings", { method: "PUT", body: JSON.stringify({ typeSections: st.typeSections }) });
    menu = (await (await m2(`/api/event-records/${ev.id}/summary`)).json()).groups.flatMap(g => g.sections.map(x => x.key));
    ok(menu.includes("accommodation"), "turned back on, it's back");
    await check("member", "an events lead can't change who sees what", m2("/api/event-records/settings", { method: "PUT", body: JSON.stringify({ roleSections: st.roleSections }) }), 403);
    await check("member", "…or the target", m2("/api/event-records/settings", { method: "PUT", body: JSON.stringify({ target: { year: 2027, amount: 1 } }) }), 403);
    await check("admin", "a director sets the 2027 target", a("/api/event-records/settings", { method: "PUT", body: JSON.stringify({ target: { year: 2027, amount: 400000 } }) }), 200);
    await check("admin", "a target needs a sensible year", a("/api/event-records/settings", { method: "PUT", body: JSON.stringify({ target: { year: 99, amount: 5 } }) }), 400);
    const list27 = await (await m2("/api/event-records?year=2027")).json();
    ok(list27.figures.target === 400000, "All events shows revenue against the 2027 target");
    const bd = await (await a("/bd")).text();
    ok(bd.includes("Events team 2027") && bd.includes("£400,000 target"), "BD shows the events team's revenue against its target");
    const dash = await (await a("/api/dashboard/entities")).json();
    ok(!(dash.rows ?? []).some(x => (x.live?.shows ?? []).some(p => p.id === rec.productionId)), "events aren't counted in the companies' live shows on Home (the events team has its own row)");

    // ── Stage 2.1: supplier directory and the event's bookings with POs ────────
    const soon = new Date(Date.now() + 20 * 86400e3), later = new Date(Date.now() + 400 * 86400e3);
    const stagingCo = await db.supplier.create({ data: { name: `Test Staging Co ${Date.now()}`, category: "contractor", insuranceExpiry: later, insuranceCover: "£10m" } });
    madeSuppliers.push(stagingCo.id);
    let dir = await (await m2("/api/event-records/suppliers")).json();
    ok(dir.canEdit === true && Array.isArray(dir.suppliers), "an events lead opens the supplier directory");
    const fnd = await (await m2(`/api/event-records/suppliers?find=${encodeURIComponent(stagingCo.name)}`)).json();
    ok(fnd.found?.some(x => x.id === stagingCo.id), "the directory finds suppliers already in the Hub's list");
    r = await m2("/api/event-records/suppliers", { method: "POST", body: JSON.stringify({ supplierId: stagingCo.id, what: "Stages, structures", status: "preferred" }) });
    ok(r.status === 201 && (await r.json()).status === "preferred", "add a supplier from the Hub's list to the events list (no copy)");
    const powerName = `Test Power Ltd ${Date.now()}`;
    r = await m2("/api/event-records/suppliers", { method: "POST", body: JSON.stringify({ name: powerName, what: "Generators, distro", contactName: "Test Sparks" }) });
    const power = await r.json();
    if (power.id) madeSuppliers.push(power.id);
    const powerRow = power.id ? await db.supplier.findUnique({ where: { id: power.id } }) : null;
    ok(r.status === 201 && powerRow?.eventsStatus === "approved" && powerRow.name === powerName, "a new supplier goes into the Hub's one supplier list");
    await check("member", "the same name twice is refused", m2("/api/event-records/suppliers", { method: "POST", body: JSON.stringify({ name: powerName }) }), 409);
    await check("member", "a certificate still to come", m2(`/api/event-records/suppliers/${power.id}/certificates`, { method: "POST", body: JSON.stringify({ kind: "Electrical certificate" }) }), 201);
    await check("member", "a wind rating with its limit", m2(`/api/event-records/suppliers/${stagingCo.id}/certificates`, { method: "POST", body: JSON.stringify({ kind: "Wind rating", receivedAt: new Date().toISOString(), expiresAt: soon.toISOString(), windLimitMph: 38 }) }), 201);
    dir = await (await m2("/api/event-records/suppliers")).json();
    ok(dir.suppliers.find(x => x.id === power.id)?.certs.label === "Electrical certificate missing" && /^Wind rating expires/.test(dir.suppliers.find(x => x.id === stagingCo.id)?.certs.label ?? ""), "the directory shows a missing and an expiring certificate");
    // Bookings
    const line = await db.budgetLine.create({ data: { productionId: rec.productionId, department: "Staging", description: "Main stage", budgeted: 10000 } });
    r = await m2(`/api/event-records/${ev.id}/bookings`, { method: "POST", body: JSON.stringify({ what: "Test main stage 12 x 10 m", arriveAt: "2027-06-07T06:00:00Z" }) });
    let bk = await r.json();
    let b1 = bk.bookings?.find(x => x.what === "Test main stage 12 x 10 m");
    ok(r.status === 201 && b1?.status.label === "To book" && bk.budgetLines.some(l => l.id === line.id), "add a booking; the event's budget lines are there to cost it to");
    await m2(`/api/event-records/${ev.id}/bookings/${b1.id}/quotes`, { method: "POST", body: JSON.stringify({ supplierId: stagingCo.id, amount: 6000 }) });
    r = await m2(`/api/event-records/${ev.id}/bookings/${b1.id}/quotes`, { method: "POST", body: JSON.stringify({ supplierName: "Test Other Stages", amount: 6400, note: "no roof" }) });
    bk = await r.json(); b1 = bk.bookings.find(x => x.id === b1.id);
    ok(r.status === 201 && b1.status.label === "2 quotes in", "two quotes to compare");
    await check("member", "a quote needs a price", m2(`/api/event-records/${ev.id}/bookings/${b1.id}/quotes`, { method: "POST", body: JSON.stringify({ supplierName: "x" }) }), 400);
    await check("member", "no PO before a supplier is chosen", m2(`/api/event-records/${ev.id}/bookings/${b1.id}/po`, { method: "POST", body: JSON.stringify({ budgetLineId: line.id }) }), 400);
    const q1 = b1.quotes.find(q => q.amount === 6000);
    bk = await (await m2(`/api/event-records/${ev.id}/bookings/${b1.id}/quotes/${q1.id}`, { method: "PUT" })).json(); b1 = bk.bookings.find(x => x.id === b1.id);
    ok(b1.supplier?.id === stagingCo.id && b1.amount === 6000 && b1.status.label === "Booked", "choosing a quote sets the supplier and price, and books it");
    await check("member", "a PO needs a budget line", m2(`/api/event-records/${ev.id}/bookings/${b1.id}/po`, { method: "POST", body: "{}" }), 400);
    r = await m2(`/api/event-records/${ev.id}/bookings/${b1.id}/po`, { method: "POST", body: JSON.stringify({ budgetLineId: line.id }) });
    bk = await r.json(); b1 = bk.bookings.find(x => x.id === b1.id);
    const po = b1?.po ? await db.purchaseOrder.findUnique({ where: { id: b1.po.id }, include: { lines: true } }) : null;
    ok(r.status === 201 && po?.productionId === rec.productionId && po.budgetLineId === line.id && po.supplierId === stagingCo.id && po.lines[0]?.unitCost === 6000 && po.status === "awaiting_approval", `Raise PO: a normal PO on the event's budget line, waiting for Finance (${b1?.po?.number})`);
    await check("member", "…only once", m2(`/api/event-records/${ev.id}/bookings/${b1.id}/po`, { method: "POST", body: JSON.stringify({ budgetLineId: line.id }) }), 409);
    await check("member", "the price is on the PO now, not the booking", m2(`/api/event-records/${ev.id}/bookings/${b1.id}`, { method: "PUT", body: JSON.stringify({ amount: 1 }) }), 409);
    await check("member", "a booking with a PO can't be removed", m2(`/api/event-records/${ev.id}/bookings/${b1.id}`, { method: "DELETE" }), 409);
    const one = await (await m2(`/api/event-records/suppliers/${stagingCo.id}`)).json();
    ok(one.past?.some(p => p.eventId === ev.id) && one.events >= 1, "the supplier's page lists the events that booked it");
    r = await m2(`/api/event-records/suppliers/${power.id}`, { method: "PUT", body: JSON.stringify({ status: null }) });
    ok(r.status === 200 && (await db.supplier.findUnique({ where: { id: power.id } }))?.eventsStatus === null, "taking a supplier off the events list leaves it in the Hub's list");

    // ── Stage 2.2: kit, crew, hotels, haulage, power plan, passes ─────────────
    const tag22 = Date.now().toString(36);
    const rentEnt = await db.entity.create({ data: { name: `ZZ Events Rentals ${tag22}`, slug: `zz-ev-rentals-${tag22}`, hasSpace: true, spaceKind: "rentals" } });
    madeEntities.push(rentEnt.id);
    const prod22 = await db.rentalProduct.create({ data: { entityId: rentEnt.id, name: `ZZ Generator ${tag22}`, category: "Power" } });
    const hire22 = await db.rentalHire.create({ data: { entityId: rentEnt.id, number: `ZZ-H-EV-${tag22}`, title: "Test event kit", status: "confirmed", outDate: new Date("2027-06-06"), returnDate: new Date("2027-06-15"), productionId: rec.productionId, lines: { create: { productId: prod22.id, quantity: 3 } }, subHires: { create: { description: "Generators", quantity: 2, supplierName: "Test Gen Hire" } } } });
    await db.crewJob.create({ data: { productionId: rec.productionId, role: "Stagehand", date: new Date("2027-06-07"), places: 4 } });
    const hotel22 = await db.hotel.create({ data: { name: `Test Hotel ${tag22}` } });
    madeHotels.push(hotel22.id);
    for (let i = 0; i < 2; i++) await db.hotelBooking.create({ data: { hotelId: hotel22.id, productionId: rec.productionId, guestName: `Test guest ${i}`, checkIn: new Date("2027-06-06"), checkOut: new Date("2027-06-15") } });
    await db.haulageMovement.create({ data: { productionId: rec.productionId, haulageCompany: "Night Run", vehicleInfo: "13.6 m", fromLocation: "Unit 2", toLocation: "Site", departureAt: new Date("2027-06-07T05:00:00Z"), cargo: "Stage and PSG kit in" } });
    let kit = await (await m2(`/api/event-records/${ev.id}/kit`)).json();
    const k1 = kit.kit?.find(h => h.id === hire22.id);
    ok(k1?.items === 3 && k1.clashes.length >= 1 && /warehouse\?hire=/.test(k1.pullSheet), "kit from Rentals: items, clashes (more than we own) and the pull sheet");
    ok(kit.subHires?.some(x => x.what === "Generators" && x.quantity === 2 && x.from === "Test Gen Hire"), "sub-hires on the event's hires show");
    ok(kit.crew?.needed >= 4 && kit.crew.booked === 0, "crew needed from the event's crew offers");
    ok(kit.hotels?.some(h => h.name === hotel22.name && h.rooms === 2 && h.from === "2027-06-06" && h.to === "2027-06-15"), "hotels grouped from Accommodation: rooms and dates");
    ok(kit.haulage?.some(m => m.what === "Stage and PSG kit in" && m.with === "Night Run · 13.6 m"), "load-in and load-out from Haulage");
    ok(kit.schedule?.some(x => x.kind === "haulage") && kit.schedule.some(x => x.kind === "arrive" && x.what === "Test main stage 12 x 10 m"), "the supplier schedule has bookings and haulage");
    r = await m2(`/api/event-records/${ev.id}/kit`, { method: "PUT", body: JSON.stringify({ power: { generators: "2 x 100 kVA + backup", fuel: "400 litres a day", refuel: "07:00" }, passes: { groups: [{ group: "Crew", count: 16, access: "All areas, backstage" }, { group: "Suppliers", count: 20, access: "Build only" }], issuedWith: "laminate" } }) });
    kit = await r.json();
    ok(r.status === 200 && kit.power.generators === "2 x 100 kVA + backup" && kit.power.refuel === "07:00" && kit.passes.groups.length === 2 && kit.passes.issuedWith === "laminate", "save the power plan and passes");
    await check("member", "nothing to save is refused", m2(`/api/event-records/${ev.id}/kit`, { method: "PUT", body: "{}" }), 400);

    // ── Stage 2.3: safety and licensing ───────────────────────────────────────
    let saf = await (await m2(`/api/event-records/${ev.id}/safety`)).json();
    ok(saf.canEdit === true && saf.emp?.length >= 8 && saf.emp.every(p => p.show?.label) && saf.pack === null, "the EMP starts from the template (no H&S pack yet)");
    ok(saf.certificates?.some(c => c.supplierId === stagingCo.id && c.kinds.includes("Wind rating") && c.kinds.includes("PLI")) && saf.wind?.mph === 38, "booked suppliers' certificates and the lowest wind limit");
    ok(saf.emp.find(p => p.key === "weather")?.show.label === `Lowest wind limit 38 mph (${stagingCo.name})`, "the weather plan reads the wind limit");
    // 3.5: weather (the dev server never asks the Met Office: a saved forecast stands in)
    await db.eventRecord.update({ where: { id: ev.id }, data: { weather: JSON.stringify({ fetchedAt: new Date().toISOString(), lat: 52, lng: -2, place: "Test Park", alerted: [], days: [{ date: "2027-06-11", code: 1, maxC: 22, windMph: 7, gustMph: 18, rainPct: 5 }, { date: "2027-06-12", code: 10, maxC: 19, windMph: 15, gustMph: 31, rainPct: 60 }, { date: "2027-06-13", code: 7, maxC: 17, windMph: 22, gustMph: 41, rainPct: 10 }] }) } });
    let wj = await (await m2(`/api/event-records/${ev.id}/weather`)).json();
    ok(wj.rows?.map(x => x.check.label).join() === "OK,Near limit,Over limit" && wj.rows[2].forecast === "Windy, 17°" && wj.wind?.mph === 38 && wj.over === 1 && wj.near === 1, "the weather table: Fri OK, Sat near limit, Sun over limit against the 38 mph wind rating");
    await check("member", "a site postcode must be a UK postcode", m2(`/api/event-records/${ev.id}/weather`, { method: "PUT", body: JSON.stringify({ weatherPostcode: "not a postcode" }) }), 400);
    wj = await (await m2(`/api/event-records/${ev.id}/weather`, { method: "PUT", body: JSON.stringify({ weatherPostcode: "sw1a1aa" }) })).json();
    ok(wj.weatherPostcode === "SW1A 1AA" && wj.rows.length === 3, "a site postcode is kept, tidied");
    await check("member", "refresh asks again (nothing sent from the dev server)", m2(`/api/event-records/${ev.id}/weather`, { method: "POST", body: "{}" }), 200);
    await db.eventRecord.update({ where: { id: ev.id }, data: { weather: null, weatherPostcode: null } });
    // 3.6: dates and sites
    let sts = await (await m2(`/api/event-records/${ev.id}/sites`, { method: "POST", body: JSON.stringify({ day: "2027-06-12", site: "Test Town A park", postcode: "st1 1aa", status: "confirmed", crewNeeded: 40 }) })).json();
    const siteA = sts.sites?.[0];
    ok(siteA?.site === "Test Town A park" && siteA.postcode === "ST1 1AA" && siteA.check.label === "Confirmed" && sts.line === "1 date · Jun 2027" && sts.canEdit === true, "a date and site is added");
    sts = await (await m2(`/api/event-records/${ev.id}/sites`, { method: "POST", body: JSON.stringify({ day: "2027-07-03", site: "Test Town B showground" }) })).json();
    ok(sts.sites.length === 2 && sts.sites[1].check.label === "Pencilled" && sts.line === "2 dates · Jun–Jul 2027", "dates sit in date order, pencilled by default");
    await check("member", "a date needs a site", m2(`/api/event-records/${ev.id}/sites`, { method: "POST", body: JSON.stringify({ day: "2027-07-03" }) }), 400);
    r = await m2(`/api/event-records/${ev.id}/safety/licences`, { method: "POST", body: JSON.stringify({ what: "Test site TEN", siteId: siteA.id, date: "2027-05-01" }) });
    ok(r.status === 201 && (await r.json()).licences.some(l => l.what === "Test site TEN" && l.siteId === siteA.id && l.site?.startsWith("Test Town A park")), "a licence for one site shows its site on Safety and licensing");
    await check("member", "a licence's site must be this event's", m2(`/api/event-records/${ev.id}/safety/licences`, { method: "POST", body: JSON.stringify({ what: "Bad", siteId: 99999999 }) }), 400);
    sts = await (await m2(`/api/event-records/${ev.id}/sites`)).json();
    ok(sts.sites[0].check.label === "Licence due" && sts.sites[0].licences.length === 1, "a site with a licence to come shows Licence due");
    const sod = await (await m2(`/api/event-records/${ev.id}/onday`)).json();
    ok(sod.days?.map(x => `${x.day} ${x.phase}`).join() === "2027-06-12 Test Town A park,2027-07-03 Test Town B showground", "a roadshow's run sheet days are its dates, named by site");
    sts = await (await m2(`/api/event-records/${ev.id}/sites/${siteA.id}`, { method: "PUT", body: JSON.stringify({ status: "cancelled" }) })).json();
    ok(sts.sites[0].check.label === "Cancelled" && sts.line === "1 date · Jul 2027", "a cancelled date drops out of the count");
    for (const x of sts.sites) await check("member", "a date is taken off", m2(`/api/event-records/${ev.id}/sites/${x.id}`, { method: "DELETE" }), 200);
    ok((await db.eventLicence.findFirst({ where: { what: "Test site TEN" } }))?.siteId === null, "its licences stay on Safety and licensing, unmarked");
    await db.eventLicence.deleteMany({ where: { eventRecordId: ev.id, what: "Test site TEN" } });
    // 3.7: public info
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const mapDoc = await db.productionDocument.create({ data: { productionId: rec.productionId, name: "Test site map v3.png", mime: "image/png", data: png, folder: "Site plans" } });
    let pinfo = await (await m2(`/api/event-records/${ev.id}/public`)).json();
    ok(pinfo.canEdit && pinfo.info.live === false && pinfo.code === null && pinfo.docs.some(x => x.id === mapDoc.id), "public info: off at first; the event's images and PDFs can be the site map");
    await check("member", "nothing published empty", m2(`/api/event-records/${ev.id}/public`, { method: "PUT", body: JSON.stringify({ part: "travel", status: "published" }) }), 400);
    await m2(`/api/event-records/${ev.id}/public`, { method: "PUT", body: JSON.stringify({ part: "opening", text: "Fri–Sun, 11:00–22:00", status: "published" }) });
    await m2(`/api/event-records/${ev.id}/public`, { method: "PUT", body: JSON.stringify({ part: "map", docId: mapDoc.id, status: "published" }) });
    await m2(`/api/event-records/${ev.id}/public`, { method: "PUT", body: JSON.stringify({ part: "travel", text: "Secret draft parking note", status: "draft" }) });
    pinfo = await (await m2(`/api/event-records/${ev.id}/public`, { method: "PUT", body: JSON.stringify({ live: true }) })).json();
    ok(pinfo.info.live && pinfo.code?.length >= 12 && pinfo.link === `/event-info/${pinfo.code}` && pinfo.rows[1].detail === "Test site map v3.png", "switching the pubPage on makes its link");
    pinfo = await (await m2(`/api/event-records/${ev.id}/public`, { method: "POST", body: JSON.stringify({ text: "Test: car park B is full" }) })).json();
    ok(pinfo.info.updates[0]?.text === "Test: car park B is full", "a last-minute update is posted");
    let pubPage = await fetch(`${BASE}/event-info/${pinfo.code}`, { redirect: "manual" });
    let pubHtml = await pubPage.text();
    ok(pubPage.status === 200 && pubHtml.includes("Fri–Sun, 11:00–22:00") && pubHtml.includes("Test: car park B is full") && !pubHtml.includes("Secret draft parking note") && pubHtml.includes(`/api/event-info/${pinfo.code}/map`), "the public pubPage shows without a login: published parts and updates, never drafts");
    const mapRes = await fetch(`${BASE}/api/event-info/${pinfo.code}/map`);
    ok(mapRes.status === 200 && mapRes.headers.get("content-type")?.startsWith("image/png"), "the published site map is served on the public pubPage");
    await check("member", "an update is taken off", m2(`/api/event-records/${ev.id}/public?update=${pinfo.info.updates[0].id}`, { method: "DELETE" }), 200);
    const oldCode = pinfo.code;
    pinfo = await (await m2(`/api/event-records/${ev.id}/public`, { method: "PUT", body: JSON.stringify({ newLink: true }) })).json();
    ok(pinfo.code !== oldCode && (await fetch(`${BASE}/event-info/${oldCode}`, { redirect: "manual" })).status === 404, "a new link stops the old one working");
    await m2(`/api/event-records/${ev.id}/public`, { method: "PUT", body: JSON.stringify({ live: false }) });
    ok((await fetch(`${BASE}/event-info/${pinfo.code}`, { redirect: "manual" })).status === 404 && (await fetch(`${BASE}/api/event-info/${pinfo.code}/map`)).status === 404, "switched off, the pubPage and its map are gone");
    ok((await fetch(`${BASE}/event-info/not-a-real-code-at-all`, { redirect: "manual" })).status === 404, "a made-up link finds nothing");
    await db.eventRecord.update({ where: { id: ev.id }, data: { publicInfo: null, publicCode: null } });
    await db.productionDocument.delete({ where: { id: mapDoc.id } });
    r = await m2(`/api/event-records/${ev.id}/safety`, { method: "PUT", body: JSON.stringify({ emp: saf.emp.map(p => (p.key === "fire" ? { ...p, status: "draft" } : p)).concat([{ title: "Test drone plan", status: "to_write" }]), numbers: { capacity: 5000, medical: 6, security: 24, stewards: 40 } }) });
    saf = await r.json();
    ok(r.status === 200 && saf.emp.find(p => p.key === "fire")?.status === "draft" && saf.emp.some(p => p.title === "Test drone plan") && saf.numbers.security === 24 && saf.emp.find(p => p.key === "numbers")?.show.label === "Numbers set", "save the EMP's parts and the numbers");
    r = await m2(`/api/event-records/${ev.id}/safety/licences`, { method: "POST", body: JSON.stringify({ what: "SAG meeting 1", dateKind: "on", date: "2027-02-09", status: "booked" }) });
    saf = await r.json();
    const lic1 = saf.licences?.find(l => l.what === "SAG meeting 1");
    ok(r.status === 201 && lic1?.when === "Tue 9 Feb" && lic1.show.label === "Booked", "add a licence or date");
    await check("member", "a licence needs a name", m2(`/api/event-records/${ev.id}/safety/licences`, { method: "POST", body: "{}" }), 400);
    r = await m2(`/api/event-records/${ev.id}/safety/licences/${lic1.id}`, { method: "PUT", body: JSON.stringify({ status: "done", reference: "SAG/27/04" }) });
    saf = await r.json();
    ok(saf.licences.find(l => l.id === lic1.id)?.show.label === "Done" && saf.licences.find(l => l.id === lic1.id)?.reference === "SAG/27/04", "change a licence's status");
    r = await m2(`/api/event-records/${ev.id}/safety/licences/${lic1.id}`, { method: "DELETE" });
    ok(r.status === 200 && !(await r.json()).licences.some(l => l.id === lic1.id), "remove a licence");
    ok((await (await m2(`/api/event-records/${ev.id}/summary`)).json()).groups?.some(g => g.sections.some(x => x.key === "safety")), "Safety and licensing is in the event's menu");

    // ── Stage 2.4: the one-PDF sign-off pack ─────────────────────────────────
    await db.productionDocument.create({ data: { productionId: rec.productionId, name: "Test site plan v3.pdf", mime: "application/pdf", data: Buffer.from("%PDF-1.4 test").toString("base64"), folder: "Site plans" } });
    let so = await (await m2(`/api/event-records/${ev.id}/signoff`)).json();
    ok(so.event?.name && so.emp?.length >= 8 && so.numbers?.security === 24 && so.sitePlans?.some(d => d.name === "Test site plan v3.pdf") && so.pack === null, "the sign-off pack has the event, EMP, numbers and site plans");
    ok(so.certificates?.some(c => c.supplier === stagingCo.name && c.certificate === "Wind rating" && c.wind === 38) && so.certificates.some(c => c.supplier === stagingCo.name && /^Public liability/.test(c.certificate)), "each booked supplier's certificates, PLI and wind limit, for the pack");
    const fakePdf = "data:application/pdf;base64," + Buffer.from("%PDF-1.4 test pack").toString("base64");
    await check("member", "the pack can't go before the H&S pack is countersigned", m2(`/api/event-records/${ev.id}/signoff/send`, { method: "POST", body: JSON.stringify({ to: "sag@example.test", message: "Hello", pdf: fakePdf }) }), 409);
    const psgCo = await db.hsCompany.findUnique({ where: { code: "PSG" } });
    if (psgCo) {
      await db.hsShowPack.create({ data: { productionId: rec.productionId, companyId: psgCo.id, writtenAt: new Date(), writtenName: "Test writer", reviewedAt: new Date(), reviewedName: "Test reviewer", counterAt: new Date(), counterName: "Test director" } });
      so = await (await m2(`/api/event-records/${ev.id}/signoff`)).json();
      ok(so.pack?.countersigned === true && so.pack.status === "signed", "a countersigned H&S pack lets it go");
      await check("member", "sending needs an email address", m2(`/api/event-records/${ev.id}/signoff/send`, { method: "POST", body: JSON.stringify({ to: "nope", message: "Hello", pdf: fakePdf }) }), 400);
      await check("member", "sending needs the PDF", m2(`/api/event-records/${ev.id}/signoff/send`, { method: "POST", body: JSON.stringify({ to: "sag@example.test", message: "Hello", pdf: "data:application/pdf;base64,bm90IGEgcGRm" }) }), 400);
      await check("member", "sending needs a message", m2(`/api/event-records/${ev.id}/signoff/send`, { method: "POST", body: JSON.stringify({ to: "sag@example.test", message: " ", pdf: fakePdf }) }), 400);
      saf = await (await m2(`/api/event-records/${ev.id}/safety`)).json();
      ok(saf.pack?.countersigned === true && saf.emp.find(p => p.key === "ras")?.show.label !== undefined, "Safety and licensing sees the H&S pack");
    }

    // ── Stage 2.5: contract and insurance ─────────────────────────────────────
    ok((await (await m2(`/api/event-records/${ev.id}/summary`)).json()).groups?.some(g => g.sections.some(x => x.key === "contract")), "Contract and insurance is in the event's menu");
    let ct = await (await m2(`/api/event-records/${ev.id}/contracts`)).json();
    ok(ct.canEdit === true && ct.contract === null && ct.cancellation.length >= 2 && ct.insuranceRows.length === 4, "an events lead sees no contract yet, the cancellation terms and the insurance table");
    await check("member", "an events lead can't change the T&Cs", m2("/api/event-records/terms", { method: "PUT", body: JSON.stringify({ body: "x".repeat(300), cancellation: [{ fromWeeks: 0, pct: 100 }] }) }), 403);
    await check("admin", "a director publishes the T&Cs", a("/api/event-records/terms", { method: "PUT", body: JSON.stringify({ body: "Test terms. " + "Clause words. ".repeat(30) + "\n8.3 Weather is insured.", cancellation: [{ fromWeeks: 10, pct: 30 }, { fromWeeks: 0, pct: 100 }] }) }), 200);
    await check("admin", "the T&Cs need a 0-week charge", a("/api/event-records/terms", { method: "PUT", body: JSON.stringify({ body: "x".repeat(300), cancellation: [{ fromWeeks: 3, pct: 100 }] }) }), 400);
    await check("admin", "a director sets PSG's cover", a("/api/event-records/terms", { method: "PUT", body: JSON.stringify({ psgCover: { insurer: "Test Insurer", cover: "£10m", expires: "2099-01-01" } }) }), 200);
    r = await m2(`/api/event-records/${ev.id}/contracts`, { method: "POST", body: JSON.stringify({ kind: "contract" }) });
    ct = await r.json();
    const ctRow = ct.contracts?.find(c => c.kind === "contract");
    ok(r.status === 201 && ctRow?.status === "draft" && ctRow.body.includes("Test terms.") && ctRow.body.includes("More than 10 weeks before: 30% of fee") && ct.insuranceRows[0].status === "In date", "the contract is made from the latest T&Cs, with the cancellation schedule, and PSG's cover shows");
    await check("member", "only one contract per event", m2(`/api/event-records/${ev.id}/contracts`, { method: "POST", body: JSON.stringify({ kind: "contract" }) }), 409);
    await check("member", "no variation before it's signed", m2(`/api/event-records/${ev.id}/contracts`, { method: "POST", body: JSON.stringify({ kind: "variation", description: "x" }) }), 409);
    await check("member", "the lead checks the wording", m2(`/api/event-records/${ev.id}/contracts/${ctRow.id}`, { method: "PUT", body: JSON.stringify({ body: ctRow.body + "\nAgreed extra: test." }) }), 200);
    await check("member", "sending needs the client's email", m2(`/api/event-records/${ev.id}/contracts/${ctRow.id}`, { method: "PUT", body: JSON.stringify({ action: "send", to: "nope" }) }), 400);
    r = await m2(`/api/event-records/${ev.id}/contracts/${ctRow.id}`, { method: "PUT", body: JSON.stringify({ action: "send", to: "client@example.test", email: false }) });
    ct = await r.json();
    const link = ct.contracts?.find(c => c.id === ctRow.id)?.link;
    ok(r.status === 200 && /^\/event-contract\/[A-Za-z0-9_-]{20,}$/.test(link ?? ""), "sending without email makes a signing link to copy");
    await check("member", "a sent contract's wording can't change", m2(`/api/event-records/${ev.id}/contracts/${ctRow.id}`, { method: "PUT", body: JSON.stringify({ body: "x".repeat(40) }) }), 409);
    const code = (link ?? "/event-contract/x").split("/").pop();
    r = await fetch(`${BASE}/api/event-contract/${code}`);
    const pub = await r.json();
    ok(r.status === 200 && pub.status === "sent" && pub.body.includes("Agreed extra: test.") && !("partySignedIp" in pub), "the client opens the signing link without logging in");
    ok((await fetch(`${BASE}/event-contract/${code}`, { redirect: "manual" })).status === 200, "the signing page opens without logging in");
    ok((await fetch(`${BASE}/api/event-contract/${"z".repeat(30)}`)).status === 404, "a made-up link doesn't open anything");
    const sigPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    ok((await fetch(`${BASE}/api/event-contract/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agree: false, name: "Test Client", signature: sigPng }) })).status === 400, "signing needs the tick");
    ok((await fetch(`${BASE}/api/event-contract/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agree: true, name: "Test Client" }) })).status === 400, "signing needs a signature");
    r = await fetch(`${BASE}/api/event-contract/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agree: true, name: "Test Client", position: "Director", signature: sigPng }) });
    ok(r.status === 200 && (await r.json()).status === "signed", "the client signs online");
    ok((await fetch(`${BASE}/api/event-contract/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agree: true, name: "Test Client", signature: sigPng }) })).status === 409, "it can't be signed twice");
    ct = await (await m2(`/api/event-records/${ev.id}/contracts`)).json();
    ok(ct.contract?.status === "signed" && ct.contract.signedBy === "Test Client" && /^\d{1,2} \w{3} \d{4}$/.test(ct.contract.signedOn ?? ""), "the event shows Signed with the date and who signed");
    ok(ct.cancellation[0]?.when === "More than 10 weeks before", "the cancellation terms come from the signed contract's T&Cs");
    await check("member", "a signed contract never changes", m2(`/api/event-records/${ev.id}/contracts/${ctRow.id}`, { method: "PUT", body: JSON.stringify({ action: "withdraw" }) }), 409);
    await check("member", "a signed contract can't be removed", m2(`/api/event-records/${ev.id}/contracts/${ctRow.id}`, { method: "DELETE" }), 409);
    await check("member", "a variation says what changes", m2(`/api/event-records/${ev.id}/contracts`, { method: "POST", body: JSON.stringify({ kind: "variation", description: " " }) }), 400);
    r = await m2(`/api/event-records/${ev.id}/contracts`, { method: "POST", body: JSON.stringify({ kind: "variation", description: "Add a second stage.", amount: 1500 }) });
    ct = await r.json();
    const vr = ct.contracts?.find(c => c.kind === "variation");
    ok(r.status === 201 && vr?.title === "Variation 1" && vr.body.includes("plus £1,500") && vr.body.includes("Add a second stage."), "after signing, changes go out as a numbered variation with its fee change");
    await check("member", "a draft variation can be removed", m2(`/api/event-records/${ev.id}/contracts/${vr.id}`, { method: "DELETE" }), 200);
    r = await m2(`/api/event-records/${ev.id}/insurance`, { method: "PUT", body: JSON.stringify({ cancellation: { status: "bound", insurer: "Test Cover", amount: 50000 }, client: { status: "received", insurer: "Client Co", expires: "2099-01-01" } }) });
    ct = await r.json();
    ok(r.status === 200 && ct.insuranceRows[1].status === "In place" && ct.insuranceRows[2].status === "Received", "the lead records event cancellation cover and the client's certificate");
    const leadId = (await db.eventRecord.findUnique({ where: { id: ev.id }, select: { eventsLeadId: true } }))?.eventsLeadId;
    if (leadId) ok((await db.notification.count({ where: { userId: leadId, title: { contains: "Event management contract signed" } } })) >= 1, "signing tells the events lead");
    await db.notification.deleteMany({ where: { title: { contains: "Event management contract signed" } } }).catch(() => {});


    // ── Stage 2.6: enquiries and venue holds ─────────────────────────────────
    {
      const brand = (await db.marketingBrand.findFirst({ where: { active: true }, select: { id: true } })) ?? (madeEnq.brand = await db.marketingBrand.create({ data: { name: "Test Events Brand", active: true }, select: { id: true } }));
      r = await fetch(`${BASE}/api/marketing/enquiry`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand: brand.id, name: "Test Website Bride", email: "test-bride@example.test", service: "events", eventType: "Wedding", eventDate: "2027-08", guests: 120, message: "Test barn wedding" }) });
      ok(r.status === 201, "the website form takes an events enquiry");
      const webEnq = await db.eventEnquiry.findFirst({ where: { email: "test-bride@example.test" }, orderBy: { id: "desc" } });
      if (webEnq) { madeEnq.enquiries.push(webEnq.id); if (webEnq.quoteId) madeEnq.quotes.push(webEnq.quoteId); if (webEnq.leadId) madeEnq.leads.push(webEnq.leadId); }
      const webQuote = webEnq?.quoteId ? await db.quote.findUnique({ where: { id: webEnq.quoteId } }) : null;
      ok(webEnq?.source === "website" && !!webEnq.leadId && webQuote?.jobType === "events" && webQuote.status === "draft" && !!webQuote.internalNotes?.includes("Test barn wedding"), "it lands as an enquiry with a draft events quote, and the Marketing lead stays");
      let enq = await (await m2("/api/event-records/enquiries")).json();
      const webRow = enq.enquiries?.find(e => e.id === webEnq?.id);
      ok(enq.canEdit === true && webRow?.status.label === "New" && webRow.line === "Private event, 120 guests" && webRow.when === "August 2027" && webRow.quote?.link === `/bd/quotes/${webEnq?.quoteId}`, "Events › Enquiries shows it New, with its event, when, and its quote");
      enq = await (await m2(`/api/event-records/enquiries/${webEnq?.id}`, { method: "PUT", body: JSON.stringify({ action: "seen" }) })).json();
      ok(enq.enquiries?.find(e => e.id === webEnq?.id)?.status.label === "Draft quote", "opening it turns New into Draft quote");
      await check("member", "a team enquiry needs a name", m2("/api/event-records/enquiries", { method: "POST", body: JSON.stringify({ email: "x@example.test" }) }), 400);
      r = await m2("/api/event-records/enquiries", { method: "POST", body: JSON.stringify({ name: "Test Charity", organisation: "Test Charity Trust", eventType: "charity", eventDate: "2027-11-05", guests: 300, message: "Gala dinner" }) });
      enq = await r.json();
      const teamRow = enq.enquiries?.find(e => e.id === enq.made);
      if (enq.made) madeEnq.enquiries.push(enq.made);
      if (teamRow?.quote) madeEnq.quotes.push(teamRow.quote.id);
      ok(r.status === 201 && teamRow?.status.label === "Draft quote" && teamRow.when === "Nov 2027", "the team adds an enquiry, with its draft quote");
      r = await m2("/api/event-records/holds", { method: "POST", body: JSON.stringify({ venueName: "Test Hotel A", forWhat: "Test Charity gala · 5 Nov", expiresAt: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), enquiryId: enq.made }) });
      enq = await r.json();
      const hA = enq.holds?.find(h => h.venueName === "Test Hotel A");
      if (hA) madeEnq.holds.push(hA.id);
      ok(r.status === 201 && hA?.ends.label === "In 2 days" && hA.ends.tone === "bad", "a venue hold shows when it ends, red when close");
      await check("member", "a hold needs a venue", m2("/api/event-records/holds", { method: "POST", body: JSON.stringify({ forWhat: "x" }) }), 400);
      await check("member", "a hold needs real dates", m2("/api/event-records/holds", { method: "POST", body: JSON.stringify({ venueName: "x", forWhat: "x", expiresAt: "soon" }) }), 400);
      enq = await (await m2(`/api/event-records/holds/${hA?.id}`, { method: "PUT", body: JSON.stringify({ status: "confirmed" }) })).json();
      ok(enq.holds?.find(h => h.id === hA?.id)?.ends.label === "Confirmed", "a hold is confirmed");
      // Stage 2.7: a proposal from the enquiry
      r = await m2("/api/event-records/proposals", { method: "POST", body: JSON.stringify({ enquiryId: teamRow?.id }) });
      const pr = await r.json();
      ok(r.status === 201 && pr.id > 0, "a proposal starts from an enquiry");
      let prop = await (await m2(`/api/event-records/proposals/${pr.id}`)).json();
      ok(prop.canEdit === true && prop.clientName === "Test Charity Trust" && prop.guests === 300 && prop.sections.length === 8 && prop.quoteId === teamRow?.quote?.id && prop.gaps.includes("Price every option"), "it carries the enquiry's client, guests and quote, with the starting sections");
      const reordered = [...prop.sections].reverse().map(x => x.kind === "prices" ? { ...x, options: x.options.map((o, i) => ({ ...o, price: 1000 * (i + 1) })), status: "done" } : x.kind === "concept" ? { ...x, body: "A warm candlelit evening", status: "done" } : { ...x, status: "done" });
      r = await m2(`/api/event-records/proposals/${pr.id}`, { method: "PUT", body: JSON.stringify({ venue: "Test Hotel A", eventDate: "2027-11-05", sections: reordered }) });
      prop = await r.json();
      ok(r.status === 200 && prop.sections[0].kind === "terms" && prop.sections.find(x => x.kind === "prices").options[2].price === 3000 && prop.venue === "Test Hotel A" && prop.gaps.length === 0, "sections are reordered, priced and saved; nothing left before it goes");
      await check("member", "a proposal date must be real", m2(`/api/event-records/proposals/${pr.id}`, { method: "PUT", body: JSON.stringify({ eventDate: "soon" }) }), 400);
      await check("member", "a section kind must be real", m2(`/api/event-records/proposals/${pr.id}`, { method: "PUT", body: JSON.stringify({ sections: [{ kind: "nope" }] }) }), 400);
      await check("member", "drafting needs a section that's saved", m2(`/api/event-records/proposals/${pr.id}/draft`, { method: "POST", body: JSON.stringify({ sectionId: "zzzzzz" }) }), 400);
      r = await m2("/api/event-records/proposals");
      ok(r.status === 200 && (await r.json()).proposals.some(x => x.id === pr.id), "it's in the proposals list");
      r = await m2("/api/event-records/proposals/library");
      const plib = await r.json();
      ok(r.status === 200 && Array.isArray(plib.cases) && Array.isArray(plib.cvs) && Array.isArray(plib.photos), "the library shared with Tenders opens for the events team");
      await check("member", "a photo that isn't cleared doesn't open", m2("/api/event-records/proposals/photo/999999999"), 404);
      madeEnq.proposalId = pr.id;
      enq = await (await m2(`/api/event-records/enquiries/${teamRow?.id}`, { method: "PUT", body: JSON.stringify({ action: "close" }) })).json();
      ok(enq.enquiries?.find(e => e.id === teamRow?.id)?.open === false && enq.enquiries.find(e => e.id === teamRow?.id)?.status.label === "Closed", "an enquiry can be closed");

      // Stage 2.8: send, track, a new version, accept and sign
      await check("member", "sending needs the client's email", m2(`/api/event-records/proposals/${pr.id}/send`, { method: "POST", body: JSON.stringify({ to: "nope" }) }), 400);
      r = await m2(`/api/event-records/proposals/${pr.id}/send`, { method: "POST", body: JSON.stringify({ to: "test-charity@example.test", email: false }) });
      prop = await r.json();
      const code1 = prop.link?.split("/").pop();
      ok(r.status === 200 && prop.status === "sent" && !!code1 && prop.sentTo === "test-charity@example.test" && prop.emailed === false, "sent: the link is made (copied, not emailed)");
      await check("member", "a sent proposal can't be changed", m2(`/api/event-records/proposals/${pr.id}`, { method: "PUT", body: JSON.stringify({ title: "x" }) }), 409);
      r = await fetch(`${BASE}/api/event-proposal/${code1}`);
      let pub = await r.json();
      ok(r.status === 200 && pub.title === prop.title && pub.status === "sent" && !("enquiry" in pub) && !("quoteId" in pub) && !JSON.stringify(pub).includes("Gala dinner"), "the client's link opens with no login, and none of the team's notes");
      ok((await fetch(`${BASE}/api/event-proposal/not-a-real-code-at-all-xx`)).status === 404, "a made-up link doesn't open");
      ok((await fetch(`${BASE}/api/event-proposal/${code1}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitor: "x" }) })).status === 400, "a bad tracking beat is refused");
      const visitor = `testvisitor${Date.now()}`;
      await fetch(`${BASE}/api/event-proposal/${code1}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitor }) });
      const conceptId = prop.sections.find(x => x.kind === "concept").id;
      await fetch(`${BASE}/api/event-proposal/${code1}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitor, seconds: 30, sections: { [conceptId]: 30 }, options: { Better: 30 } }) });
      prop = await (await m2(`/api/event-records/proposals/${pr.id}`)).json();
      ok(!!prop.openedAt && prop.tracking.opens === 1 && prop.tracking.seconds > 0 && prop.tracking.seconds <= 30 && prop.tracking.mostViewed === "Concept and mood board" && prop.tracking.topOption === "Better", "Tracking shows the open, time spent (never more than has passed), most viewed and the option looked at most");
      const leadUser = { id: member.id };
      ok(!leadUser || (await db.notification.count({ where: { userId: leadUser.id, title: { contains: "Test Charity Trust opened the proposal" } } })) === 1, "the team is told it's been opened");
      await check("member", "once opened it can't be taken back", m2(`/api/event-records/proposals/${pr.id}/send`, { method: "DELETE" }), 409);
      r = await m2(`/api/event-records/proposals/${pr.id}/version`, { method: "POST" });
      const v2 = await r.json();
      madeEnq.proposalIds = [pr.id, v2.id];
      prop = await (await m2(`/api/event-records/proposals/${v2.id}`)).json();
      ok(r.status === 201 && prop.version === 2 && prop.status === "draft" && prop.sections.length === 8, "a new version is a draft copy, v2");
      pub = await (await fetch(`${BASE}/api/event-proposal/${code1}`)).json();
      ok(pub.replaced === true && !pub.sections, "the old link says there's a newer version");
      r = await m2(`/api/event-records/proposals/${v2.id}`, { method: "PUT", body: JSON.stringify({ depositPercent: 50 }) });
      await check("member", "the first payment is a %", m2(`/api/event-records/proposals/${v2.id}`, { method: "PUT", body: JSON.stringify({ depositPercent: 150 }) }), 400);
      r = await m2(`/api/event-records/proposals/${v2.id}/send`, { method: "POST", body: JSON.stringify({ to: "test-charity@example.test", email: false }) });
      const code2 = (await r.json()).link?.split("/").pop();
      const accept = b => fetch(`${BASE}/api/event-proposal/${code2}/accept`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
      const SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
      ok((await accept({ agree: true, name: "Test Signer", signature: SIG })).status === 400, "accepting needs an option");
      ok((await accept({ option: "Better", name: "Test Signer", signature: SIG })).status === 400, "accepting needs the T&Cs ticked");
      ok((await accept({ option: "Better", agree: true, name: "Test Signer" })).status === 400, "accepting needs a signature");
      r = await accept({ option: "Better", agree: true, name: "Test Signer", position: "Chair", email: "test-signer@example.test", signature: SIG });
      pub = await r.json();
      ok(r.status === 200 && pub.status === "accepted" && pub.accepted?.option === "Better" && pub.accepted.price === 2000 && pub.accepted.name === "Test Signer", "the client picks Better, accepts and signs");
      ok((await accept({ option: "Better", agree: true, name: "Test Signer", signature: SIG })).status === 409, "it can't be accepted twice");
      prop = await (await m2(`/api/event-records/proposals/${v2.id}`)).json();
      const evId = prop.eventRecordId;
      if (evId) made.push(evId);
      const evRec = evId ? await db.eventRecord.findUnique({ where: { id: evId }, include: { production: { select: { name: true, feeStages: { where: { kind: "event" }, orderBy: { sortOrder: "asc" } } } }, contracts: true } }) : null;
      const wonQ = await db.quote.findUnique({ where: { id: teamRow?.quote?.id ?? 0 }, include: { lines: true } });
      ok(prop.status === "accepted" && prop.accepted?.option === "Better" && wonQ?.status === "accepted" && wonQ.lines.length === 1 && wonQ.lines[0].unitPrice === 2000, "it becomes the quote: won, with the chosen option as its line");
      ok(!!evRec && evRec.quoteId === wonQ?.id && evRec.eventType === "charity" && evRec.feeType === "set" && evRec.fee === 2000 && evRec.production.feeStages.length === 2 && evRec.production.feeStages[0].amount === 1000 && evRec.production.feeStages[1].amount === 1000, "then the event, with the fee and its payments (half now, the rest before the event)");
      ok(evRec?.contracts.some(c => c.kind === "contract" && c.status === "signed" && c.partySignedName === "Test Signer" && c.partyPosition === "Chair"), "the contract is on the event, signed");
      ok((await db.eventEnquiry.findUnique({ where: { id: teamRow?.id ?? 0 } }))?.eventRecordId === evId, "the enquiry shows Event set up");
      ok(!leadUser || (await db.notification.count({ where: { userId: leadUser.id, title: { contains: "Test Charity Trust accepted the proposal" } } })) === 1, "the team is told it's accepted");
      await check("member", "an accepted proposal can't have a new version", m2(`/api/event-records/proposals/${v2.id}/version`, { method: "POST" }), 409);
    }

    // ── Stage 1.4: from a won quote or tender, and Copy an event ───────────────
    const qClient = await db.client.findFirst({ select: { id: true } }); // the fee checks above make one on an empty database
    const quote = await db.quote.create({ data: { number: `S-TEST-${Date.now()}`, title: "Test Awards Night quote", jobType: "events", status: "accepted", decidedAt: new Date(), clientId: qClient.id,
      lines: { create: [{ section: "Staging", description: "Stage", quantity: 1, unitCost: 4000, unitPrice: 6000 }, { section: "Staging", description: "Lights", quantity: 2, unitCost: 500, unitPrice: 900 }, { section: "Crew", description: "Crew days", quantity: 10, unitCost: 200, unitPrice: 300 }, { section: "Extras", description: "Left out", quantity: 1, unitCost: 999, unitPrice: 999, leaveOut: true }] } } });
    const tender = await db.tender.create({ data: { title: "Test Council Food Festival", buyer: "Test Council", value: 25000, outcome: "won", resultAt: new Date(), contractStart: new Date("2027-08-14"), contractEnd: new Date("2027-08-15") } });
    try {
      r = await m2("/api/event-records/sources");
      const srcs = await r.json();
      ok(r.status === 200 && srcs.quotes.some(q => q.id === quote.id && q.value === 10800) && srcs.tenders.some(t => t.id === tender.id), "New from a won quote lists won Events quotes (with their value) and won tenders");
      r = await m2("/api/event-records", { method: "POST", body: JSON.stringify({ fromQuoteId: quote.id, name: "Test Awards Night", eventType: "awards" }) });
      const fq = await r.json();
      if (fq.id) made.push(fq.id);
      const fqRec = fq.id ? await db.eventRecord.findUnique({ where: { id: fq.id }, include: { production: { include: { budgetLines: true } } } }) : null;
      const staging = fqRec?.production.budgetLines.find(b => b.department === "Staging");
      ok(r.status === 201 && fqRec?.quoteId === quote.id && fqRec.status === "confirmed" && fqRec.value === 10800 && fqRec.production.bdClientId === qClient.id && staging?.budgeted === 5000 && fqRec.production.budgetLines.length === 2,
        "an event from a won quote: confirmed, its client and value, a budget line per section at cost (left-out items not counted)");
      r = await m2(`/api/event-records/${fq.id}`);
      ok((await r.json()).cameFrom?.label?.startsWith(`Quote ${quote.number}`), "its Overview says it came from the quote");
      await check("member", "the same quote can't make a second event", m2("/api/event-records", { method: "POST", body: JSON.stringify({ fromQuoteId: quote.id, name: "Again", eventType: "awards" }) }), 409);
      const srcs2 = await (await m2("/api/event-records/sources")).json();
      ok(!srcs2.quotes.some(q => q.id === quote.id), "…and it leaves the list of won quotes");
      r = await m2("/api/event-records", { method: "POST", body: JSON.stringify({ fromTenderId: tender.id, name: "Test Council Food Festival", eventType: "outdoor" }) });
      const ft = await r.json();
      if (ft.id) made.push(ft.id);
      const ftRec = ft.id ? await db.eventRecord.findUnique({ where: { id: ft.id } }) : null;
      ok(r.status === 201 && ftRec?.tenderId === tender.id && ftRec.value === 25000 && ftRec.contactName === "Test Council" && ftRec.liveStart?.toISOString().startsWith("2027-08-14"), "an event from a won tender: its value, the buyer as contact, the contract dates as live dates");
      // Copy an event
      await db.productionContact.create({ data: { productionId: fqRec.productionId, name: "Test Venue Manager", role: "Venue" } });
      await db.productionDocument.create({ data: { productionId: fqRec.productionId, name: "Site plan v3.pdf", mime: "application/pdf", data: "", folder: "Site plans" } });
      await db.productionDocument.create({ data: { productionId: fqRec.productionId, name: "Signed contract.pdf", mime: "application/pdf", data: "", folder: "General" } });
      await db.feeStage.create({ data: { productionId: fqRec.productionId, kind: "event", label: "On booking", amount: 100 } });
      r = await m2(`/api/event-records/${fq.id}/copy`, { method: "POST", body: JSON.stringify({ name: "Test Awards Night 2028", liveStart: "2028-03-16", liveEnd: "2028-03-16" }) });
      const cp = await r.json();
      if (cp.id) made.push(cp.id);
      const cpRec = cp.id ? await db.eventRecord.findUnique({ where: { id: cp.id }, include: { production: { include: { budgetLines: true, contacts: true, productionDocuments: true, feeStages: true } } } }) : null;
      ok(r.status === 201 && cpRec?.copiedFromId === fq.id && cpRec.eventType === "awards" && cpRec.status === "pencilled" && cpRec.production.name === "Test Awards Night 2028" && cpRec.liveStart?.toISOString().startsWith("2028-03-16"),
        "Copy an event: a pencilled copy on the new dates, same type");
      ok(cpRec?.production.budgetLines.length === 2 && cpRec.production.contacts.length === 1 && cpRec.production.productionDocuments.length === 1 && cpRec.production.productionDocuments[0].name === "Site plan v3.pdf" && cpRec.production.feeStages.length === 0 && cpRec.quoteId === null,
        "…brings across the budget lines, contacts and site plans, and leaves behind fees, other documents and the quote");
      await check("freelancer", "crew can't copy events", f(`/api/event-records/${fq.id}/copy`, { method: "POST", body: "{}" }), 403);
    } finally {
      await db.quote.delete({ where: { id: quote.id } }).catch(() => {});
      await db.tender.delete({ where: { id: tender.id } }).catch(() => {});
    }

    // ── Other roles ────────────────────────────────────────────────────────────
    await check("admin", "a director sees every event", a(`/api/event-records/${ev.id}`), 200);
    // ── Stage 3.1: run sheets and on the day ───────────────────────────────
    let od = await (await m2(`/api/event-records/${ev.id}/onday`)).json();
    ok(od.canEdit === true && od.days.length === 9 && od.days[0].day === "2027-06-07" && od.days[0].phase === "Build" && od.days.find(x => x.day === "2027-06-12")?.phase === "Live" && od.sheets.length === 0, "On the day lists every day, build to de-rig, with no run sheets yet");
    r = await m2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-12", rows: [{ time: "13:30", what: "Act 1 on stage", where: "Main stage", who: "Stage manager" }, { time: "11:00", what: "Gates open", where: "Main gate", who: "All" }] }) });
    od = await r.json();
    ok(r.status === 200 && od.sheets[0].day === "2027-06-12" && od.sheets[0].status === "draft" && od.sheets[0].rows[0].what === "Gates open", "a day's run sheet saves, in time order, as a draft");
    await check("member", "a run sheet line needs a real time", m2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-12", rows: [{ time: "later", what: "x" }] }) }), 400);
    await check("member", "an empty run sheet can't be Ready", m2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-13", status: "ready" }) }), 400);
    od = await (await m2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-13", copyFrom: "2027-06-12" }) })).json();
    ok(od.sheets.find(x => x.day === "2027-06-13")?.rows.length === 2, "another day is copied in");
    od = await (await m2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-12", status: "ready" }) })).json();
    ok(od.sheets.find(x => x.day === "2027-06-12")?.status === "ready", "it's marked Ready");
    od = await (await m2(`/api/event-records/${ev.id}/onday/sheets?day=2027-06-13`, { method: "DELETE" })).json();
    ok(!od.sheets.some(x => x.day === "2027-06-13"), "a draft day is deleted");
    await check("member", "channels need a number", m2(`/api/event-records/${ev.id}/onday`, { method: "PUT", body: JSON.stringify({ channels: [{ ch: "", label: "Site" }] }) }), 400);
    od = await (await m2(`/api/event-records/${ev.id}/onday`, { method: "PUT", body: JSON.stringify({ channels: [{ ch: 3, label: "Stage" }, { ch: 1, label: "Site and production" }] }) })).json();
    ok(od.channels.map(c => c.ch).join() === "1,3", "radio channels are set");
    const siteC = await db.productionContact.create({ data: { productionId: rec.productionId, name: "Test Site Manager", role: "Site manager", phone: "07000 000000", email: "test-site@example.test" } });
    // 3.1b: the festival's artists, Add to run sheet, cues
    ok(od.type?.key === "outdoor" && od.type.title === "Artists and stages" && Array.isArray(od.lineup), "a festival's On the day has Artists and stages");
    od = await (await m2(`/api/event-records/${ev.id}/onday`, { method: "PUT", body: JSON.stringify({ lineup: [{ name: "Test Act 1", kind: "artist", day: "2027-06-12", stage: "Main stage", lineCheck: "13:15", start: "13:30", end: "14:15" }] }) })).json();
    const act1 = od.lineup?.[0];
    ok(act1?.name === "Test Act 1" && act1.lineCheck === "13:15", "the line-up saves");
    await check("member", "a line-up time must be real", m2(`/api/event-records/${ev.id}/onday`, { method: "PUT", body: JSON.stringify({ lineup: [{ name: "X", start: "soon" }] }) }), 400);
    r = await m2(`/api/event-records/${ev.id}/onday`, { method: "PUT", body: JSON.stringify({ addAct: act1?.id }) });
    od = await r.json();
    const sat = od.sheets?.find(x => x.day === "2027-06-12");
    ok(r.status === 200 && od.added === 2 && sat?.rows.some(x => x.time === "13:15" && x.what === "Test Act 1 line check") && sat.rows.some(x => x.time === "13:30" && x.what === "Test Act 1 on stage (to 14:15)"), "Add to run sheet puts the act's line check and slot on that day, in time order");
    od = await (await m2(`/api/event-records/${ev.id}/onday`, { method: "PUT", body: JSON.stringify({ addAct: act1?.id }) })).json();
    ok(od.added === 0 && od.sheets.find(x => x.day === "2027-06-12")?.rows.length === sat?.rows.length, "…and adding it again doesn't put it on twice");
    od = await (await m2(`/api/event-records/${ev.id}/onday`, { method: "PUT", body: JSON.stringify({ cues: [{ ref: "LX 1", dept: "LX", day: "2027-06-12", cue: "Stage wash up", standby: "On gates open" }] }) })).json();
    ok(od.cues?.[0]?.ref === "LX 1", "the cue sheet saves");
    await check("member", "a site contact's channel must be one of the event's", m2(`/api/event-records/${ev.id}/onday`, { method: "PUT", body: JSON.stringify({ siteContacts: [{ contactId: siteC.id, radio: 9 }] }) }), 400);
    od = await (await m2(`/api/event-records/${ev.id}/onday`, { method: "PUT", body: JSON.stringify({ siteContacts: [{ contactId: siteC.id, radio: 1 }] }) })).json();
    ok(od.siteContacts[0]?.name === "Test Site Manager" && od.siteContacts[0].radio === 1 && od.siteContacts[0].phone === "07000 000000", "site contacts are picked from the event's contacts, with their channel");
    await m2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-11", rows: [{ time: "09:00", what: "Draft only" }] }) });
    // 3.2: send to phones
    let phoneCrew = await db.crew.findFirst({ where: { userId: freelancer.id } });
    const madeCrew = [];
    if (!phoneCrew) { phoneCrew = await db.crew.create({ data: { name: "Test Events Phone Crew", discipline: "LX", worksFor: "psg", workerType: "freelancer", userId: freelancer.id } }); madeCrew.push(phoneCrew.id); }
    const noApp = await db.crew.create({ data: { name: "Test Events No App", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    madeCrew.push(noApp.id);
    const phoneContent = { days: [{ id: "d1", date: "2027-06-12", label: "Live" }], roles: [{ id: "r1", role: "Site crew", type: "crew", kit: null }], cells: { "r1:d1": { count: 2, call: "08:00", end: "22:00", split: null, notes: null, kit: null } } };
    const phonePlan = await db.crewPlan.create({ data: { name: "Test Events crew booking", status: "confirmed", productionId: rec.productionId, content: JSON.stringify(phoneContent) } });
    await db.crewPlanPick.create({ data: { planId: phonePlan.id, roleId: "r1", crewId: noApp.id, dayIds: JSON.stringify(["d1"]), status: "confirmed", toldAt: new Date(), token: `testevph1${Date.now()}abcdefghij` } });
    const phonePick = await db.crewPlanPick.create({ data: { planId: phonePlan.id, roleId: "r1", crewId: phoneCrew.id, dayIds: JSON.stringify(["d1"]), status: "confirmed", toldAt: new Date(), token: `testevph2${Date.now()}abcdefghij` } });
    await check("member", "a draft day can't go to phones", m2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-11", send: true }) }), 400);
    const sendSince = new Date();
    r = await m2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-12", send: true }) });
    od = await r.json();
    let satSent = od.sheets?.find(x => x.day === "2027-06-12");
    ok(r.status === 200 && od.sent?.crew === 2 && od.sent.noLogin === 1 && od.sent.sent === 1 && satSent?.publishedAt && satSent.sentCount === 1 && satSent.changedSinceSent === false && od.phones?.crew === 2 && od.phones.withApp === 1, "Send to phones: reaches the booked crew with the app, and says who hasn't got it");
    ok((await db.notification.findMany({ where: { userId: freelancer.id, kind: "event_run_sheet_sent", createdAt: { gte: sendSince } } })).length === 1, "crew with the app are told their run sheet has arrived");
    od = await (await m2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-12", rows: [...satSent.rows, { time: "15:00", what: "Trader restock window", where: "Service road" }] }) })).json();
    ok(od.sheets.find(x => x.day === "2027-06-12")?.changedSinceSent === true, "a change after sending shows as Changed since sent");
    await check("member", "staff can't open the crew phone view", m2(`/api/crew-app/events/${ev.id}`), 403);
    // 3.4: crew hours
    const clock = await db.crewClock.create({ data: { pickId: phonePick.id, date: "2027-06-12", inAt: new Date(Date.now() - 13 * 3600e3), inTime: "07:00" } });
    let hrs = await (await m2(`/api/event-records/${ev.id}/hours?day=2027-06-12`)).json();
    let hr = hrs.rows?.find(x => x.clockId === clock.id);
    ok(hr && hr.onShift && hr.todayLabel.startsWith("13 h") && hr.check.label === "Over 12 h · max 14" && hrs.rows.some(x => x.clockId === null && x.check.label === "No sign-in") && hrs.alerts >= 1, "crew hours: signed in 13 h shows Over 12 h; booked without signing in shows too");
    hrs = await (await m2(`/api/event-records/${ev.id}/hours`, { method: "POST", body: JSON.stringify({ clockId: clock.id, kind: "meal" }) })).json();
    hr = hrs.rows.find(x => x.clockId === clock.id);
    ok(hr.breaks.length === 1 && hr.breaks[0].kind === "meal", "a meal break is marked taken");
    await check("member", "a break is tea or meal", m2(`/api/event-records/${ev.id}/hours`, { method: "POST", body: JSON.stringify({ clockId: clock.id, kind: "nap" }) }), 400);
    await check("member", "only sign-ins on this event", m2(`/api/event-records/${ev.id}/hours`, { method: "POST", body: JSON.stringify({ clockId: 99999999, kind: "tea" }) }), 404);
    await check("member", "a break is taken off", m2(`/api/event-records/${ev.id}/hours?break=${hr.breaks[0].id}`, { method: "DELETE" }), 200);
    await db.crewClock.delete({ where: { id: clock.id } });


    await setPerms(member, { modules: ["productions", "events"], allProductions: false, eventsRole: "pm" });
    await db.productionTeam.deleteMany({ where: { productionId: rec.productionId, userId: member.id } });
    const m3 = await login(member.email);
    await check("member", "a PM not on the team: refused", m3(`/api/event-records/${ev.id}`), 403);
    await check("member", "…and its production too", m3(`/api/productions/${rec.productionId}/contacts`), 403);
    await db.productionTeam.create({ data: { productionId: rec.productionId, userId: member.id } });
    await check("member", "a PM on the team can't turn production management on", m3(`/api/event-records/${ev.id}/pm`, { method: "PUT", body: JSON.stringify({ on: true }) }), 403);
    await db.productionTeam.deleteMany({ where: { productionId: rec.productionId, userId: member.id } });
    await setPerms(member, { modules: ["finance"], allProductions: false });
    const m4 = await login(member.email);
    await check("member", "Finance tick: sees every event", m4(`/api/event-records/${ev.id}`), 200);
    await check("member", "Finance: shared contacts", m4(`/api/productions/${rec.productionId}/contacts`), 200);
    await check("member", "Finance can't change the event", m4(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ name: "x" }) }), 403);
    const other = await db.production.findFirst({ where: { eventOnly: false, archived: false }, select: { id: true } });
    if (other) await check("member", "Finance-only (no Productions): not other productions", m4(`/api/productions/${other.id}/contacts`), 403);
    await check("member", "a browser can't send the Events mark itself", m4(`/api/productions/${rec.productionId}/contacts`, { headers: { "x-hub-events-door": "1" } }), 400);
    await check("member", "Finance: sees the checklist", m4(`/api/event-records/${ev.id}/checklist`), 200);
    await check("member", "Finance can't change the checklist", m4(`/api/event-records/${ev.id}/checklist`, { method: "POST", body: JSON.stringify({ weeks: 1, title: "x" }) }), 403);
    await check("member", "Finance: sees Set up", m4("/api/event-records/settings"), 200);
    await check("member", "Finance can't change Set up", m4("/api/event-records/settings", { method: "PUT", body: JSON.stringify({ typeSections: {} }) }), 403);
    await check("member", "Finance: sees the bookings", m4(`/api/event-records/${ev.id}/bookings`), 200);
    await check("member", "Finance can't book suppliers", m4(`/api/event-records/${ev.id}/bookings`, { method: "POST", body: JSON.stringify({ what: "x" }) }), 403);
    await check("member", "Finance: sees the supplier directory", m4("/api/event-records/suppliers"), 200);
    await check("member", "Finance: sees kit and crew", m4(`/api/event-records/${ev.id}/kit`), 200);
    await check("member", "Finance: sees safety and licensing", m4(`/api/event-records/${ev.id}/safety`), 200);
    await check("member", "Finance: can look at the sign-off pack", m4(`/api/event-records/${ev.id}/signoff`), 200);
    await check("member", "Finance can't send it", m4(`/api/event-records/${ev.id}/signoff/send`, { method: "POST", body: "{}" }), 403);
    await check("member", "Finance: sees the contract and insurance", m4(`/api/event-records/${ev.id}/contracts`), 200);
    await check("member", "Finance can't make a variation", m4(`/api/event-records/${ev.id}/contracts`, { method: "POST", body: JSON.stringify({ kind: "variation", description: "x" }) }), 403);
    await check("member", "Finance can't change the insurance", m4(`/api/event-records/${ev.id}/insurance`, { method: "PUT", body: "{}" }), 403);
    await check("member", "Finance: reads the T&Cs", m4("/api/event-records/terms"), 200);
    await check("member", "Finance: sees enquiries", m4("/api/event-records/enquiries"), 200);
    await check("member", "Finance can't add enquiries", m4("/api/event-records/enquiries", { method: "POST", body: JSON.stringify({ name: "x" }) }), 403);
    await check("member", "Finance: sees proposals", m4("/api/event-records/proposals"), 200);
    await check("member", "Finance can't send a proposal", m4("/api/event-records/proposals/1/send", { method: "POST", body: JSON.stringify({ to: "x@example.test" }) }), 403);
    await check("member", "Finance can't start a proposal", m4("/api/event-records/proposals", { method: "POST", body: JSON.stringify({ enquiryId: 1 }) }), 403);
    await check("member", "Finance can't hold venues", m4("/api/event-records/holds", { method: "POST", body: JSON.stringify({ venueName: "x", forWhat: "x" }) }), 403);
    await check("member", "Finance can't add licences", m4(`/api/event-records/${ev.id}/safety/licences`, { method: "POST", body: JSON.stringify({ what: "x" }) }), 403);
    await check("member", "Finance can't change the power plan", m4(`/api/event-records/${ev.id}/kit`, { method: "PUT", body: JSON.stringify({ power: {} }) }), 403);
    await check("member", "Finance can't change templates", m4("/api/event-records/templates", { method: "POST", body: JSON.stringify({ name: "x" }) }), 403);
    await check("member", "Finance can't set up events", m4("/api/event-records", { method: "POST", body: JSON.stringify({ name: "x", eventType: "outdoor" }) }), 403);

    await check("member", "Finance: not the run sheets", m4(`/api/event-records/${ev.id}/onday`), 403);
    await check("member", "Finance can't change run sheets", m4(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-12", rows: [] }) }), 403);
    await setPerms(freelancer, { modules: ["events"], allProductions: false });
    const f2 = await login(freelancer.email);
    await check("freelancer", "crew not on the team: refused", f2(`/api/event-records/${ev.id}`), 403);
    await db.productionTeam.create({ data: { productionId: rec.productionId, userId: freelancer.id } });
    await check("freelancer", "crew on the team: opens it", f2(`/api/event-records/${ev.id}`), 200);
    r = await f2(`/api/event-records/${ev.id}/onday`);
    const crewOd = await r.json();
    ok(r.status === 200 && crewOd.canEdit === false && crewOd.sheets.length === 1 && crewOd.sheets[0].day === "2027-06-12" && crewOd.days.length === 1 && crewOd.contacts.length === 0 && crewOd.siteContacts[0]?.email === null && crewOd.siteContacts[0]?.phone === "07000 000000", "crew see Ready run sheets only, site contacts with phones, not the contacts sheet or emails");
    await check("freelancer", "crew can't change run sheets", f2(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-12", rows: [] }) }), 403);
    let mine = await (await f2("/api/crew-app/events")).json();
    ok(mine.events?.some(e => e.id === ev.id && e.sheets === 1 && e.nextDay === "2027-06-12"), "the event is on the crew member's phone");
    let ph = await (await f2(`/api/crew-app/events/${ev.id}`)).json();
    ok(ph.days?.length === 1 && ph.days[0].day === "2027-06-12" && ph.days[0].phase === "Live" && !ph.days[0].rows.some(x => x.what === "Trader restock window") && ph.channels.length === 2 && ph.siteContacts[0]?.phone === "07000 000000" && ph.siteContacts[0].email === undefined && ph.shifts.some(x => x.id === phonePick.id), "the phone shows the run sheet as sent (not later changes), radio, site phones and their shift");
    await check("admin", "a director sends it again", a(`/api/event-records/${ev.id}/onday/sheets`, { method: "PUT", body: JSON.stringify({ day: "2027-06-12", send: true }) }), 200);
    ph = await (await f2(`/api/crew-app/events/${ev.id}`)).json();
    ok(ph.days[0].rows.some(x => x.what === "Trader restock window"), "sending again puts the change on phones");
    await check("freelancer", "an event they're not on isn't on their phone", f2("/api/crew-app/events/99999999"), 404);
    // 3.3: live issues from the phone
    const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const adminOnTeam = await db.productionTeam.findFirst({ where: { productionId: rec.productionId, userId: admin.id } });
    if (!adminOnTeam) await db.productionTeam.create({ data: { productionId: rec.productionId, userId: admin.id } });
    const issueSince = new Date();
    await check("freelancer", "an issue needs saying what it is", f2(`/api/crew-app/events/${ev.id}`, { method: "POST", body: JSON.stringify({ do: "issue", text: "" }) }), 400);
    await check("freelancer", "photos must be pictures", f2(`/api/crew-app/events/${ev.id}`, { method: "POST", body: JSON.stringify({ do: "issue", text: "x", photos: [{ name: "a.txt", dataUrl: "data:text/plain;base64,aGk=" }] }) }), 400);
    r = await f2(`/api/crew-app/events/${ev.id}`, { method: "POST", body: JSON.stringify({ do: "issue", text: "Queue at main gate past barrier 3", place: "Main gate", photos: [{ name: "queue.png", dataUrl: tinyPng }] }) });
    const rep1 = await r.json();
    ok(r.status === 201 && /^\d{2}:\d{2}$/.test(rep1.time ?? ""), "crew report a live issue from their phone, with a photo");
    ok((await db.notification.findMany({ where: { userId: admin.id, kind: "event_issue_reported", createdAt: { gte: issueSince } } })).length === 1 && (await db.notification.findMany({ where: { userId: freelancer.id, kind: "event_issue_reported", createdAt: { gte: issueSince } } })).length === 0, "the events team on the event are told (not the crew member who reported it)");
    ph = await (await f2(`/api/crew-app/events/${ev.id}`)).json();
    ok(ph.myIssues?.[0]?.text === "Queue at main gate past barrier 3" && ph.myIssues[0].status === "open", "their phone shows what they reported, and its status");
    const iss = await db.eventIssue.findUnique({ where: { id: rep1.id }, include: { photos: true } });
    let il = await (await a(`/api/event-records/${ev.id}/issues?day=${iss.day}`)).json();
    const hubIssue = il.issues?.find(x => x.id === rep1.id);
    ok(hubIssue?.fromPhone === true && hubIssue.photos.length === 1 && hubIssue.reportedByName && il.canEdit === true, "it's in the Hub's day log with its photo");
    await check("admin", "its photo opens in the Hub", a(hubIssue.photos[0].url), 200);
    il = await (await a(`/api/event-records/${ev.id}/issues/${rep1.id}`, { method: "PUT", body: JSON.stringify({ status: "action", action: "Stewards sent" }) })).json();
    ok(il.issues.find(x => x.id === rep1.id)?.action === "Stewards sent", "the team say what's being done");
    await check("admin", "a status must be one of the three", a(`/api/event-records/${ev.id}/issues/${rep1.id}`, { method: "PUT", body: JSON.stringify({ status: "nope" }) }), 400);
    // 4.1: client funds (a director)
    const fb = `/api/event-records/${ev.id}/funds`;
    let fj = await (await a(fb)).json();
    ok(fj.canEdit && fj.canSetLimit && fj.limit === 1000 && fj.totals.held === 0 && fj.calls.length === 0, "client funds start empty, with a £1,000 approval limit");
    fj = await (await a(fb, { method: "POST", body: JSON.stringify({ call: { label: "Test call 1", amount: 5000 } }) })).json();
    const call1 = fj.calls[0];
    ok(call1?.due === "On booking" && call1.show.label === "Draft", "a funds call is added, due on booking");
    await check("admin", "a call is marked sent", a(`${fb}/calls/${call1.id}`, { method: "PUT", body: JSON.stringify({ status: "sent" }) }), 200);
    fj = await (await a(`${fb}/calls/${call1.id}`, { method: "PUT", body: JSON.stringify({ status: "received", receivedAmount: 5000, receivedAt: "2027-01-03" }) })).json();
    ok(fj.totals.received === 5000 && fj.totals.held === 5000 && fj.statement[0]?.what === "Test call 1 received", "received money is held and on the statement");
    await check("admin", "a received call stays", a(`${fb}/calls/${call1.id}`, { method: "DELETE" }), 400);
    fj = await (await a(fb, { method: "POST", body: JSON.stringify({ payment: { payee: "Test Staging Co", what: "deposit", reference: "TS-1", amount: 800, dueDate: "2027-02-01" }, file: { name: "inv.png", dataUrl: `data:image/png;base64,${"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="}` } }) })).json();
    const pSmall = fj.payments.find(x => x.reference === "TS-1");
    fj = await (await a(fb, { method: "POST", body: JSON.stringify({ payment: { payee: "Test Power Co", reference: "TP-1", amount: 1500 } }) })).json();
    const pBig = fj.payments.find(x => x.reference === "TP-1");
    // 5.2: the events lead hears funds came in, and that an invoice waits on the client
    const alLead = (await db.eventRecord.findUnique({ where: { id: ev.id }, select: { eventsLeadId: true } })).eventsLeadId;
    const alN = await db.notification.findMany({ where: { userId: alLead, link: `/events/${ev.id}?section=funds` }, select: { kind: true, title: true } });
    ok(alN.some(n => n.kind === "event_funds_received") && alN.some(n => n.kind === "event_funds_waiting" && n.title.includes("Test Power Co")), "the events lead is told funds are in, and an invoice is waiting on the client (Teams too)");
    ok(pSmall?.status === "approved" && pSmall.files.length === 1 && pBig?.status === "client" && pBig.show.label === "Client to approve" && fj.totals.committed === 2300 && fj.totals.available === 2700, "under the limit it's ready to pay; over it waits for the client; committed and available follow");
    await check("admin", "over the limit, the client approves first", a(`${fb}/payments/${pBig.id}`, { method: "PUT", body: JSON.stringify({ do: "pay" }) }), 400);
    await check("admin", "say who approved it for the client", a(`${fb}/payments/${pBig.id}`, { method: "PUT", body: JSON.stringify({ do: "clientOk" }) }), 400);
    fj = await (await a(`${fb}/payments/${pBig.id}`, { method: "PUT", body: JSON.stringify({ do: "clientOk", by: "Test client by email" }) })).json();
    ok(fj.payments.find(x => x.id === pBig.id)?.clientOkBy === "Test client by email", "the client's approval is recorded, with how it came");
    fj = await (await a(`${fb}/payments/${pSmall.id}`, { method: "PUT", body: JSON.stringify({ do: "pay", paidAt: "2027-01-12", paidRef: "BACS 1" }) })).json();
    ok(fj.totals.paidOut === 800 && fj.totals.held === 4200 && fj.statement.length === 2 && fj.statement[1].balance === 4200, "paid: out of the fund and on the statement");
    fj = await (await a(fb, { method: "POST", body: JSON.stringify({ payment: { payee: "Test Marquee Co", reference: "TM-1", amount: 4300 } }) })).json();
    const pTooBig = fj.payments.find(x => x.reference === "TM-1");
    await a(`${fb}/payments/${pTooBig.id}`, { method: "PUT", body: JSON.stringify({ do: "clientOk", by: "Test client" }) });
    r = await a(`${fb}/payments/${pTooBig.id}`, { method: "PUT", body: JSON.stringify({ do: "pay" }) });
    ok(r.status === 400 && (await r.json()).error.startsWith("Not enough held"), "nothing is paid until the funds are held");
    fj = await (await a(fb)).json();
    ok(fj.reconciliation.outcome.kind === "shortfall" && fj.reconciliation.outcome.amount === 1600 && fj.reconciliation.open === 2, "the shortfall shows for a final funds call");
    await check("admin", "a paid invoice stays on the statement", a(`${fb}/payments/${pSmall.id}`, { method: "DELETE" }), 400);
    r = await a(`${fb}/files/${fj.payments.find(x => x.id === pSmall.id).files[0].id}`);
    ok(r.status === 200 && r.headers.get("content-type")?.startsWith("image/png"), "the invoice behind a payment opens");
    r = await a(`${fb}?csv=1`);
    ok(r.status === 200 && (await r.text()).startsWith("Date,What,In,Out,Balance"), "the statement exports as a spreadsheet");
    fj = await (await a(fb, { method: "PUT", body: JSON.stringify({ limit: 2500 }) })).json();
    ok(fj.limit === 2500, "the events lead or a director sets the approval limit per event");
    await check("admin", "a refund needs an amount", a(fb, { method: "POST", body: JSON.stringify({ payment: { kind: "refund" } }) }), 400);
    await check("member", "Finance see client funds", m4(fb), 200);
    await check("freelancer", "crew: not client funds", f2(fb), 403);
    await db.eventFundPayment.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventFundCall.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventRecord.update({ where: { id: ev.id }, data: { fundLimit: null } });
    // 4.2: the client view, from the client's own login
    const cvU = users.find(u => u.role === "client");
    const cvOld = await db.user.findUnique({ where: { id: cvU.id }, select: { clientId: true } });
    const cvOldBd = (await db.production.findUnique({ where: { id: rec.productionId }, select: { bdClientId: true } })).bdClientId;
    const cvCo = await db.client.create({ data: { name: "Test Events Client View Co", type: "corporate" } });
    await db.user.update({ where: { id: cvU.id }, data: { clientId: null } });
    await db.production.update({ where: { id: rec.productionId }, data: { bdClientId: cvCo.id } });
    const cvC = await login(cvU.email);
    const cvB = `/api/event-records/${ev.id}/client`;
    let cvJ = await (await cvC(`/api/my-events?e=${ev.id}`)).json();
    ok(!cvJ.events?.some(x => x.id === ev.id) && cvJ.event?.id !== ev.id, "a client login from another company doesn't see the event");
    await check("client", "a client can't open the team's side", cvC(cvB), 403);
    await check("admin", "staff don't get the client's page", a("/api/my-events"), 403);
    cvJ = await (await a(cvB, { method: "POST", body: JSON.stringify({ access: { name: "Test Planner", email: cvU.email.toUpperCase(), kind: "venue_planner" } }) })).json();
    ok(cvJ.told === true && cvJ.access.some(x => x.email === cvU.email.toLowerCase() && x.state === "login" && x.kind === "venue_planner"), "a venue or planner with a client login is let in by email, and told");
    await check("admin", "a staff login can't be let in as a client", a(cvB, { method: "POST", body: JSON.stringify({ access: { name: "x", email: users.find(u => u.role === "member").email } }) }), 409);
    cvJ = await (await cvC(`/api/my-events?e=${ev.id}`)).json();
    ok(cvJ.event?.id === ev.id && cvJ.event.name && cvJ.event.keyDates.some(k => k.label === "Build starts") && cvJ.event.fund === null, "let in, they see the event: key dates, and no fund until there is one");
    const cvAid = (await (await a(cvB)).json()).access.find(x => x.email === cvU.email.toLowerCase()).id;
    await a(`${cvB}/access/${cvAid}`, { method: "DELETE" });
    cvJ = await (await cvC(`/api/my-events?e=${ev.id}`)).json();
    ok(cvJ.event?.id !== ev.id, "taken off, they don't see it any more");
    await db.user.update({ where: { id: cvU.id }, data: { clientId: cvCo.id } });
    cvJ = await (await cvC(`/api/my-events?e=${ev.id}`)).json();
    ok(cvJ.event?.id === ev.id && cvJ.me.company === "Test Events Client View Co", "everyone with a client login at the event's client company sees it, as TWS clients see builds");
    // Shared things
    cvJ = await (await a(cvB, { method: "POST", body: JSON.stringify({ item: { title: "Test site plan v3", kind: "signoff", note: "New trader area" }, file: { name: "plan.png", dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" } }) })).json();
    await a(cvB, { method: "POST", body: JSON.stringify({ item: { title: "Test run sheet Saturday", kind: "comment" } }) });
    await a(cvB, { method: "POST", body: JSON.stringify({ item: { title: "Test supplier list", kind: "info" } }) });
    await check("admin", "something shared needs a name", a(cvB, { method: "POST", body: JSON.stringify({ item: { title: "" } }) }), 400);
    cvJ = await (await cvC(`/api/my-events?e=${ev.id}`)).json();
    const cvPlan = cvJ.event.items.find(i => i.title === "Test site plan v3"), cvRun = cvJ.event.items.find(i => i.title === "Test run sheet Saturday"), cvList = cvJ.event.items.find(i => i.title === "Test supplier list");
    ok(cvPlan?.show.label === "Sign off" && cvPlan.fileName === "plan.png" && cvRun?.show.label === "Comment" && cvList?.show.label === "View", "the client sees what's shared: to sign off, comment on, or read");
    r = await cvC(`/api/my-events/${ev.id}/items/${cvPlan.id}`);
    ok(r.status === 200 && r.headers.get("content-type")?.startsWith("image/png"), "the client opens the file");
    await check("client", "asking for changes needs a comment", cvC(`/api/my-events/${ev.id}/items/${cvPlan.id}`, { method: "PUT", body: JSON.stringify({ decision: "changes" }) }), 400);
    await check("client", "the client signs it off", cvC(`/api/my-events/${ev.id}/items/${cvPlan.id}`, { method: "PUT", body: JSON.stringify({ decision: "approved" }) }), 200);
    await check("client", "signed off is signed off", cvC(`/api/my-events/${ev.id}/items/${cvPlan.id}`, { method: "PUT", body: JSON.stringify({ decision: "changes", comment: "x" }) }), 400);
    await cvC(`/api/my-events/${ev.id}/items/${cvRun.id}`, { method: "PUT", body: JSON.stringify({ comment: "Move the raffle to 4pm" }) });
    cvJ = await (await a(cvB)).json();
    ok(cvJ.items.find(i => i.id === cvPlan.id)?.status === "approved" && cvJ.items.find(i => i.id === cvPlan.id).decidedBy === (await db.user.findUnique({ where: { id: cvU.id } })).name && cvJ.items.find(i => i.id === cvRun.id)?.comment === "Move the raffle to 4pm", "the team see the sign-off (who) and the comment");
    // Key dates and messages
    await check("admin", "key dates are checked", a(cvB, { method: "PUT", body: JSON.stringify({ dates: [{ label: "Final site plan", date: "march" }] }) }), 400);
    await a(cvB, { method: "PUT", body: JSON.stringify({ dates: [{ label: "Test final site plan", date: "2027-03-01" }] }) });
    await check("client", "a message needs words", cvC(`/api/my-events/${ev.id}/messages`, { method: "POST", body: JSON.stringify({ body: " " }) }), 400);
    await check("client", "the client messages the team", cvC(`/api/my-events/${ev.id}/messages`, { method: "POST", body: JSON.stringify({ body: "Test: can we add a second bar?" }) }), 201);
    cvJ = await (await a(cvB, { method: "POST", body: JSON.stringify({ message: { body: "Test: yes, by the main stage" } }) })).json();
    ok(cvJ.messages.length === 2 && cvJ.messages[0].fromClient && !cvJ.messages[1].fromClient, "the team see the client's message and answer");
    cvJ = await (await cvC(`/api/my-events?e=${ev.id}`)).json();
    ok(cvJ.event.messages.at(-1)?.body === "Test: yes, by the main stage" && cvJ.event.keyDates.some(k => k.label === "Test final site plan"), "the client sees the answer and the key date");
    // Their fund: approve from their login
    const fb2 = `/api/event-records/${ev.id}/funds`;
    let cvF = await (await a(fb2, { method: "POST", body: JSON.stringify({ call: { label: "Test CV call", amount: 3000 } }) })).json();
    await a(`${fb2}/calls/${cvF.calls[0].id}`, { method: "PUT", body: JSON.stringify({ status: "received" }) });
    cvF = await (await a(fb2, { method: "POST", body: JSON.stringify({ payment: { payee: "Test CV Power", reference: "CVP-1", amount: 1200 } }) })).json();
    const cvPay = cvF.payments.find(x => x.reference === "CVP-1");
    cvF = await (await a(fb2, { method: "POST", body: JSON.stringify({ payment: { payee: "Test CV Fencing", reference: "CVF-1", amount: 1100 } }) })).json();
    const cvPay2 = cvF.payments.find(x => x.reference === "CVF-1");
    cvJ = await (await cvC(`/api/my-events?e=${ev.id}`)).json();
    ok(cvJ.event.fund?.paidIn === 3000 && cvJ.event.fund.balance === 3000 && cvJ.event.fund.waiting.length === 2 && cvJ.event.fund.waiting[0].label === "Test CV Power invoice · £1,200.00", "the client sees paid in, spent, balance and what's waiting for their approval");
    const cvNote = await db.notification.findFirst({ where: { userId: cvU.id, kind: "event_for_client", title: { contains: "Test CV Power" } } });
    ok(!!cvNote, "the client is told an invoice is waiting for them");
    await check("client", "the client approves a supplier invoice from their login", cvC(`/api/my-events/${ev.id}/funds/${cvPay.id}`, { method: "PUT", body: JSON.stringify({ do: "approve" }) }), 200);
    await check("client", "only once", cvC(`/api/my-events/${ev.id}/funds/${cvPay.id}`, { method: "PUT", body: JSON.stringify({ do: "approve" }) }), 400);
    await check("client", "a question needs words", cvC(`/api/my-events/${ev.id}/funds/${cvPay2.id}`, { method: "PUT", body: JSON.stringify({ do: "query" }) }), 400);
    await check("client", "the client asks about an invoice", cvC(`/api/my-events/${ev.id}/funds/${cvPay2.id}`, { method: "PUT", body: JSON.stringify({ do: "query", comment: "Is this the extra fencing?" }) }), 200);
    cvF = await (await a(fb2)).json();
    const cvMsgs = (await (await a(cvB)).json()).messages;
    ok(cvF.payments.find(x => x.id === cvPay.id)?.status === "approved" && cvF.payments.find(x => x.id === cvPay.id).clientOkBy.includes("client login") && cvF.payments.find(x => x.id === cvPay2.id)?.status === "client" && cvMsgs.at(-1)?.body.startsWith("About the Test CV Fencing invoice CVF-1"), "approved from their login it's ready to pay; a question comes to the team as a message");
    r = await a(`${fb2}/payments/${cvPay.id}`, { method: "PUT", body: JSON.stringify({ do: "pay" }) });
    cvJ = await (await cvC(`/api/my-events?e=${ev.id}`)).json();
    ok(r.status === 200 && cvJ.event.fund.spent === 1200 && cvJ.event.fund.statement.length === 2, "paid, it's on the client's statement");
    await check("member", "Finance see the client view", m4(cvB), 200);
    await check("member", "Finance don't change it", m4(cvB, { method: "POST", body: JSON.stringify({ message: { body: "x" } }) }), 403);
    await check("freelancer", "crew: not the client view", f2(cvB), 403);
    await db.eventFundPayment.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventFundCall.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventClientItem.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventClientMessage.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventClientAccess.deleteMany({ where: { eventRecordId: ev.id } });
    await db.notification.deleteMany({ where: { userId: cvU.id, kind: "event_for_client" } });
    await db.eventRecord.update({ where: { id: ev.id }, data: { clientDates: null } });
    await db.production.update({ where: { id: rec.productionId }, data: { bdClientId: cvOldBd } });
    await db.user.update({ where: { id: cvU.id }, data: { clientId: cvOld.clientId } });
    await db.client.delete({ where: { id: cvCo.id } });
    // 4.3: fee still due at the build (the event moved to build in 3 days for this check)
    const fwOld = await db.production.findUnique({ where: { id: rec.productionId }, select: { startDate: true, endDate: true } });
    const fwD = n => new Date(Date.now() + n * 864e5);
    await db.production.update({ where: { id: rec.productionId }, data: { startDate: fwD(3), endDate: fwD(9) } });
    const fwS = await db.feeStage.create({ data: { productionId: rec.productionId, kind: "event", label: "Test fee before build", amount: 999, dueDate: fwD(1) } });
    let fw = await (await a(`/api/event-records/${ev.id}/fee`)).json();
    ok(fw.warning?.stage === "week" && fw.warning.amount >= 999 && fw.warning.text.includes("still to be paid before the build"), "the Fee box warns a fee payment is still due before the build");
    const fwL = await (await a(`/api/event-records`)).json();
    const fwRow = (fwL.events ?? []).find(x => x.id === ev.id);
    ok(fwRow?.feeDue?.stage === "week", "the events list flags it");
    const fwC = await (await f2(`/api/event-records`)).json();
    ok((fwC.events ?? []).every(x => !x.feeDue), "crew don't see fee warnings");
    const fwBefore = fw.warning.amount;
    await db.feeStage.update({ where: { id: fwS.id }, data: { paidAt: new Date() } });
    fw = await (await a(`/api/event-records/${ev.id}/fee`)).json();
    ok(fwBefore === 999 ? fw.warning === null : fw.warning?.amount === fwBefore - 999, "paid, it comes off the warning");
    await db.feeStage.delete({ where: { id: fwS.id } });
    await db.production.update({ where: { id: rec.productionId }, data: fwOld });
    // 4.4: income
    const inB = `/api/event-records/${ev.id}/income`;
    let inJ = await (await a(inB)).json();
    ok(inJ.canEdit && inJ.sponsors.length === 0 && inJ.charity === false, "income starts empty; fundraising waits until asked for on a festival");
    inJ = await (await a(inB, { method: "POST", body: JSON.stringify({ sponsor: { name: "Test Brewery", benefits: "Bar branding, 20 tickets", value: 2500, status: "agreed" } }) })).json();
    const inS = inJ.sponsors[0];
    await check("admin", "a sponsor needs a name", a(inB, { method: "POST", body: JSON.stringify({ sponsor: { name: "" } }) }), 400);
    inJ = await (await a(`${inB}/sponsors/${inS.id}`, { method: "PUT", body: JSON.stringify({ logo: { name: "logo.png", dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" } }) })).json();
    ok(inJ.sponsors[0].show.label === "Logo to approve", "a logo goes up to approve");
    await check("admin", "asking for changes says what", a(`${inB}/sponsors/${inS.id}`, { method: "PUT", body: JSON.stringify({ logoDecision: "changes" }) }), 400);
    inJ = await (await a(`${inB}/sponsors/${inS.id}`, { method: "PUT", body: JSON.stringify({ logoDecision: "approved" }) })).json();
    r = await a(`${inB}/sponsors/${inS.id}`);
    ok(inJ.sponsors[0].logoStatus === "approved" && inJ.sponsors[0].show.label === "Agreed" && r.status === 200, "the logo is approved, and opens");
    inJ = await (await a(`${inB}/sponsors/${inS.id}`, { method: "PUT", body: JSON.stringify({ status: "paid", invoiceRef: "INV-1" }) })).json();
    ok(inJ.totals.sponsors === 2500 && inJ.totals.sponsorsPaid === 2500, "a paid sponsor counts as paid");
    inJ = await (await a(inB, { method: "POST", body: JSON.stringify({ trader: { name: "Test Pizza Van", kind: "food", pitch: "F1", size: "6 × 3 m", fee: 450, gas: true, status: "confirmed", paperwork: { hygiene: true, pli: true, ra: true } } }) })).json();
    const inT = inJ.traders[0];
    ok(inT.paperwork.text === "Gas cert missing" && inT.feeLabel === "£450" && inJ.totals.traders === 450, "a trader: pitch, fee and the paperwork still missing");
    inJ = await (await a(`${inB}/traders/${inT.id}`, { method: "PUT", body: JSON.stringify({ paperwork: { hygiene: true, pli: true, ra: true, gas: true } }) })).json();
    ok(inJ.traders[0].paperwork.text === "All in", "with the gas certificate in, it's all in");
    await a(inB, { method: "PUT", body: JSON.stringify({ fundraiseTarget: 1000 }) });
    await a(inB, { method: "POST", body: JSON.stringify({ fundraise: { kind: "raffle", label: "Test raffle tickets", amount: 320 } }) });
    inJ = await (await a(inB, { method: "POST", body: JSON.stringify({ fundraise: { kind: "auction", label: "Test lot 1", donor: "A donor", winner: "A bidder", amount: 400, paid: false } }) })).json();
    const inL = inJ.fundraising.find(x => x.label === "Test lot 1");
    ok(inJ.charity && inJ.totals.raised === 720 && inJ.totals.toCollect === 400 && inJ.totals.toTarget === 280 && inJ.byKind.length === 2, "fundraising against the target, with what's still to collect");
    inJ = await (await a(`${inB}/fundraise/${inL.id}`, { method: "PUT", body: JSON.stringify({ paid: true }) })).json();
    ok(inJ.totals.toCollect === 0, "the winner pays");
    await check("member", "Finance keep income", m4(inB, { method: "POST", body: JSON.stringify({ fundraise: { label: "Test Finance donation", amount: 5 } }) }), 201);
    await check("freelancer", "crew: not income", f2(inB), 403);
    await check("admin", "taking a trader off", a(`${inB}/traders/${inT.id}`, { method: "DELETE" }), 200);
    await db.eventSponsor.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventTrader.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventFundraise.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventRecord.update({ where: { id: ev.id }, data: { fundraiseTarget: null } });
    // 4.5: wrap-up
    const wrB = `/api/event-records/${ev.id}/wrap`;
    const wrOld = await db.eventRecord.findUnique({ where: { id: ev.id }, select: { status: true } });
    await db.eventRecord.update({ where: { id: ev.id }, data: { status: "wrap" } });
    let wrJ = await (await a(wrB)).json();
    ok(wrJ.canEdit && wrJ.canClose && wrJ.blockers.some(b => /client score/.test(b)) && wrJ.after.length === 5, "the wrap-up opens with what's still to do");
    await check("admin", "a client score over 10", a(wrB, { method: "PUT", body: JSON.stringify({ clientScore: 11 }) }), 400);
    wrJ = await (await a(wrB, { method: "PUT", body: JSON.stringify({ clientScore: 9, wentWell: "Test went well", feedback: "sent", photos: 142 }) })).json();
    ok(wrJ.wrap.clientScore === 9 && wrJ.after.find(x => x.key === "photos").value === "142 added", "the debrief is filled in");
    await check("admin", "a rating out of range", a(wrB, { method: "POST", body: JSON.stringify({ rating: { name: "Test Staging", score: 6 } }) }), 400);
    await a(wrB, { method: "POST", body: JSON.stringify({ rating: { name: "Test Staging", score: 5 } }) });
    wrJ = await (await a(wrB, { method: "POST", body: JSON.stringify({ rating: { name: "Build crew", kind: "crew", score: 4.5 } }) })).json();
    wrJ = await (await a(wrB, { method: "POST", body: JSON.stringify({ rating: { name: "Test Staging", score: 3, note: "Late" } }) })).json();
    ok(wrJ.ratings.length === 2 && wrJ.ratings.find(r => r.name === "Test Staging").score === 3, "ratings: one per supplier, changed not doubled");
    const wrV = await db.eventContract.create({ data: { eventRecordId: ev.id, kind: "variation", number: 99, title: "Test extra power", body: "x", amount: 750, status: "signed" } });
    wrJ = await (await a(wrB)).json();
    ok(wrJ.extras.toSend.length === 1 && wrJ.extras.total === 750 && wrJ.blockers.some(b => /extras/.test(b)), "a signed variation is an agreed extra, to send before closing");
    await check("admin", "it can't close with extras unsent", a(wrB, { method: "POST", body: JSON.stringify({ action: "close" }) }), 400);
    await check("member", "Finance send the extras", m4(wrB, { method: "POST", body: JSON.stringify({ action: "extras" }) }), 200);
    wrJ = await (await a(wrB)).json();
    ok(wrJ.extras.toSend.length === 0 && wrJ.extrasSentAt && wrJ.blockers.length === 0, "sent extras are marked, and the event is ready to close");
    await check("admin", "nothing new to send", a(wrB, { method: "POST", body: JSON.stringify({ action: "extras" }) }), 400);
    await check("freelancer", "crew: not the wrap-up", f2(wrB), 403);
    wrJ = await (await a(wrB, { method: "POST", body: JSON.stringify({ action: "close" }) })).json();
    let wrR = await db.eventRecord.findUnique({ where: { id: ev.id }, select: { status: true, closeMargin: true, closedAt: true } });
    ok(wrJ.status === "closed" && wrR.status === "closed" && wrR.closedAt && wrJ.closeMargin === wrJ.margin.pct, "the event closes with its margin and score");
    await check("admin", "a closed wrap-up is locked", a(wrB, { method: "PUT", body: JSON.stringify({ wentWell: "x" }) }), 400);
    await check("admin", "a director opens it again", a(wrB, { method: "POST", body: JSON.stringify({ action: "reopen" }) }), 200);
    wrJ = await (await a(wrB, { method: "POST", body: JSON.stringify({ action: "rebook" }) })).json();
    const wrNew = wrJ.rebook && await db.eventRecord.findUnique({ where: { id: wrJ.rebook.id }, select: { id: true, status: true, copiedFromId: true } });
    if (wrNew) made.push(wrNew.id);
    ok(wrNew && wrNew.status === "pencilled" && wrNew.copiedFromId === ev.id && wrJ.after.find(x => x.key === "rebook").value === "Dates pencilled", "re-book pencils the same event next year");
    await check("admin", "only once", a(wrB, { method: "POST", body: JSON.stringify({ action: "rebook" }) }), 400);
    await db.eventContract.delete({ where: { id: wrV.id } });
    await db.eventRating.deleteMany({ where: { eventRecordId: ev.id } });
    await db.eventRecord.update({ where: { id: ev.id }, data: { status: wrOld.status, wrap: null, extrasSent: null, extrasSentAt: null, extrasSentBy: null, closedAt: null, closedBy: null, closeMargin: null, rebookId: null } });
    // 5.3: Ask Claude (access and drafts; Claude itself isn't called in tests)
    const clB = `/api/event-records/${ev.id}/claude`;
    let clJ = await (await a(clB)).json();
    ok(clJ.tasks.length === 6 && Array.isArray(clJ.drafts), "a director sees all six Ask Claude jobs");
    clJ = await (await m4(clB)).json();
    ok(clJ.tasks.length > 0 && !clJ.tasks.some(t => t.key === "runsheet"), "Finance don't get run sheet jobs (no run sheets in their role)");
    await check("member", "Finance can't ask for a run sheet", m4(clB, { method: "POST", body: JSON.stringify({ task: "runsheet" }) }), 403);
    await check("freelancer", "crew: no Ask Claude", f2(clB), 403);
    await check("admin", "a job Claude doesn't do", a(clB, { method: "POST", body: JSON.stringify({ task: "sing" }) }), 400);
    await check("admin", "a question needs words", a(clB, { method: "POST", body: JSON.stringify({ task: "ask", question: "" }) }), 400);
    const clD = await db.eventDraft.create({ data: { eventRecordId: ev.id, task: "overdue", text: "Test draft", createdById: users.find(u => u.role === "admin").id, createdByName: "Test" } });
    clJ = await (await a(`${clB}/${clD.id}`, { method: "PUT", body: JSON.stringify({ reviewed: true }) })).json();
    ok(clJ.drafts.find(x => x.id === clD.id)?.status === "reviewed" && clJ.drafts.find(x => x.id === clD.id)?.reviewedBy, "a person marks a draft reviewed");
    await check("freelancer", "crew can't touch drafts", f2(`${clB}/${clD.id}`, { method: "DELETE" }), 403);
    await check("admin", "a draft is taken off", a(`${clB}/${clD.id}`, { method: "DELETE" }), 200);
    // 5.1: dashboard
    const dbY = (await db.eventRecord.findUnique({ where: { id: ev.id }, select: { liveStart: true } })).liveStart?.getUTCFullYear() ?? 2027;
    const dbJ = await (await a(`/api/event-records/dashboard?year=${dbY}`)).json();
    ok(dbJ.year === dbY && dbJ.byType.length === 5 && typeof dbJ.revenue === "number" && Array.isArray(dbJ.byLead), "the dashboard opens for a director");
    await check("member", "Finance see the dashboard", m4(`/api/event-records/dashboard?year=${dbY}`), 200);
    await check("freelancer", "crew: no dashboard", f2("/api/event-records/dashboard"), 403);
    r = await a("/events/dashboard", { headers: { accept: "text/html" } });
    ok(r.status === 200 && (await r.text()).includes("By events lead"), "the dashboard page shows");
    ph = await (await f2(`/api/crew-app/events/${ev.id}`)).json();
    ok(ph.myIssues[0].status === "action" && ph.myIssues[0].action === "Stewards sent", "…and the reporter sees it on their phone");
    il = await (await a(`/api/event-records/${ev.id}/issues`, { method: "POST", body: JSON.stringify({ text: "Bin full, food court" }) })).json();
    ok(il.issues?.some(x => x.text === "Bin full, food court" && !x.fromPhone), "the team log an issue in the Hub");
    await check("freelancer", "crew can read the day's issues in the Hub", f2(`/api/event-records/${ev.id}/issues`), 200);
    await check("freelancer", "crew can't log one in the Hub", f2(`/api/event-records/${ev.id}/issues`, { method: "POST", body: JSON.stringify({ text: "x" }) }), 403);
    await check("freelancer", "crew can't change one", f2(`/api/event-records/${ev.id}/issues/${rep1.id}`, { method: "PUT", body: JSON.stringify({ status: "done" }) }), 403);
    await check("member", "Finance: not the issues", m4(`/api/event-records/${ev.id}/issues`), 403);
    await check("member", "Finance: not crew hours", m4(`/api/event-records/${ev.id}/hours`), 403);
    await check("freelancer", "crew: not everyone's hours", f2(`/api/event-records/${ev.id}/hours`), 403);
    await check("freelancer", "crew: not the weather panel", f2(`/api/event-records/${ev.id}/weather`), 403);
    await check("freelancer", "crew: not the dates list", f2(`/api/event-records/${ev.id}/sites`), 403);
    await check("freelancer", "crew: can't change the public page", f2(`/api/event-records/${ev.id}/public`, { method: "PUT", body: JSON.stringify({ live: true }) }), 403);
    await check("admin", "an issue logged by mistake is removed", a(`/api/event-records/${ev.id}/issues/${rep1.id}`, { method: "DELETE" }), 200);
    if (!adminOnTeam) await db.productionTeam.deleteMany({ where: { productionId: rec.productionId, userId: admin.id } });
    await db.crewPlanPick.update({ where: { id: phonePick.id }, data: { status: "released" } });
    await db.productionTeam.deleteMany({ where: { productionId: rec.productionId, userId: freelancer.id } });
    await check("freelancer", "let go and off the team: the event leaves their phone", f2(`/api/crew-app/events/${ev.id}`), 404);
    await db.productionTeam.create({ data: { productionId: rec.productionId, userId: freelancer.id } });
    await db.crewPlan.delete({ where: { id: phonePlan.id } }).catch(() => {});
    for (const cid of madeCrew) await db.crew.delete({ where: { id: cid } }).catch(() => {});
    await check("freelancer", "crew: not the shared contacts sheet", f2(`/api/productions/${rec.productionId}/contacts`), 403);
    st = await (await a("/api/event-records/settings")).json();
    await check("admin", "a director lets crew see contacts", a("/api/event-records/settings", { method: "PUT", body: JSON.stringify({ roleSections: { ...st.roleSections, crew: ["onday", "contacts"] } }) }), 200);
    await check("freelancer", "…so crew on the team now get the contacts sheet", f2(`/api/productions/${rec.productionId}/contacts`), 200);
    await a("/api/event-records/settings", { method: "PUT", body: JSON.stringify({ roleSections: st.roleSections }) });
    await check("freelancer", "…and not once it's taken off again", f2(`/api/productions/${rec.productionId}/contacts`), 403);
    await check("freelancer", "crew: not Set up", f2("/api/event-records/settings"), 403);
    // Stage 5.4: who sees what, as the plan says. Client funds and the contract: events lead, Finance and directors
    // (a PM sees the budget, not those); crew: run sheets only (site contacts once a director allows it); clients:
    // only their own login (tested in 4.2).
    const wsOld = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
    const wsE = `/api/event-records/${ev.id}`;
    await setPerms(member, { modules: ["productions", "events"], allProductions: false, eventsRole: "pm" });
    const wsTeam = await db.productionTeam.findFirst({ where: { productionId: rec.productionId, userId: member.id } }) ?? await db.productionTeam.create({ data: { productionId: rec.productionId, userId: member.id } });
    const wsP = await login(member.email);
    for (const [what, url, want] of [["client funds", `${wsE}/funds`, 403], ["the contract", `${wsE}/contracts`, 403], ["income", `${wsE}/income`, 200], ["run sheets", `${wsE}/onday`, 200], ["wrap-up", `${wsE}/wrap`, 200]]) await check("member", `who sees what: a PM and ${what}`, wsP(url), want);
    await setPerms(member, { modules: ["finance"], allProductions: false });
    const wsF = await login(member.email);
    for (const [what, url, want] of [["client funds", `${wsE}/funds`, 200], ["the contract", `${wsE}/contracts`, 200], ["income", `${wsE}/income`, 200], ["run sheets", `${wsE}/onday`, 403], ["wrap-up", `${wsE}/wrap`, 200]]) await check("member", `who sees what: Finance and ${what}`, wsF(url), want);
    await db.user.update({ where: { id: member.id }, data: { permissions: wsOld } });
    await db.productionTeam.delete({ where: { id: wsTeam.id } }).catch(() => {});
    for (const [what, url, want] of [["client funds", `${wsE}/funds`, 403], ["the contract", `${wsE}/contracts`, 403], ["income", `${wsE}/income`, 403], ["wrap-up", `${wsE}/wrap`, 403], ["the budget", `/api/productions/${rec.productionId}/budget`, 403], ["run sheets", `${wsE}/onday`, 200]]) await check("freelancer", `who sees what: crew and ${what}`, f2(url, url.endsWith("/budget") ? { method: "POST", body: "{}" } : undefined), want);
    await check("freelancer", "crew: not the bookings", f2(`/api/event-records/${ev.id}/bookings`), 403);
    await check("freelancer", "crew: not the supplier directory", f2("/api/event-records/suppliers"), 403);
    await check("freelancer", "crew: not kit and crew", f2(`/api/event-records/${ev.id}/kit`), 403);
    await check("freelancer", "crew: not safety and licensing", f2(`/api/event-records/${ev.id}/safety`), 403);
    await check("freelancer", "crew: not the sign-off pack", f2(`/api/event-records/${ev.id}/signoff`), 403);
    await check("freelancer", "crew: not the contract", f2(`/api/event-records/${ev.id}/contracts`), 403);
    await check("freelancer", "crew: not the T&Cs", f2("/api/event-records/terms"), 403);
    await check("freelancer", "crew: not enquiries", f2("/api/event-records/enquiries"), 403);
    await check("freelancer", "crew: not proposals", f2("/api/event-records/proposals"), 403);
    await check("freelancer", "crew can't send proposals", f2("/api/event-records/proposals/1/send", { method: "POST", body: JSON.stringify({ to: "x@example.test" }) }), 403);
    await check("freelancer", "crew: not the proposal library", f2("/api/event-records/proposals/library"), 403);
    await check("freelancer", "crew: not the checklist", f2(`/api/event-records/${ev.id}/checklist`), 403);
    await check("freelancer", "crew can't set up events", f2("/api/event-records", { method: "POST", body: JSON.stringify({ name: "x", eventType: "outdoor" }) }), 403);
  } finally {
    await db.setting.deleteMany({ where: { key: { in: ["events.rules", "events.targets", "events.psgInsurance"] } } }).catch(() => {});
    await db.eventTerms.deleteMany({ where: { version: { gt: termsBefore } } }).catch(() => {});
    for (const st of savedSettings) await db.setting.create({ data: { key: st.key, value: st.value } }).catch(() => {});
    await db.eventChecklistTemplate.deleteMany({ where: { name: { startsWith: "Test " } } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { name: "Test Events crew booking" } }).catch(() => {});
    await db.crew.deleteMany({ where: { name: { in: ["Test Events Phone Crew", "Test Events No App"] } } }).catch(() => {});
    for (const sid of madeSuppliers) await db.supplier.delete({ where: { id: sid } }).catch(() => {});
    for (const eid of madeEntities) { await db.rentalHire.deleteMany({ where: { entityId: eid } }).catch(() => {}); await db.rentalProduct.deleteMany({ where: { entityId: eid } }).catch(() => {}); await db.entity.delete({ where: { id: eid } }).catch(() => {}); }
    for (const id of made) {
      const e = await db.eventRecord.findUnique({ where: { id }, select: { productionId: true } });
      if (e) await db.purchaseOrder.deleteMany({ where: { productionId: e.productionId } }).catch(() => {});
      if (e) await db.companyInvoice.deleteMany({ where: { productionId: e.productionId } }).catch(() => {});
      if (e) await db.production.delete({ where: { id: e.productionId } }).catch(() => {});
    }
    for (const hid of madeHotels) await db.hotel.delete({ where: { id: hid } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client.id } }).catch(() => {});
    await db.eventVenueHold.deleteMany({ where: { id: { in: madeEnq.holds } } }).catch(() => {});
    if (madeEnq.proposalId) await db.eventProposal.delete({ where: { id: madeEnq.proposalId } }).catch(() => {});
    for (const pid of madeEnq.proposalIds ?? []) await db.eventProposal.delete({ where: { id: pid } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ title: { contains: "Test Charity Trust" } }, { title: { contains: "Raise the first fee invoice: Test Charity" } }] } }).catch(() => {});
    await db.eventEnquiry.deleteMany({ where: { id: { in: madeEnq.enquiries } } }).catch(() => {});
    await db.quote.deleteMany({ where: { id: { in: madeEnq.quotes } } }).catch(() => {});
    await db.marketingLead.deleteMany({ where: { id: { in: madeEnq.leads } } }).catch(() => {});
    await db.notification.deleteMany({ where: { title: { contains: "Test Website Bride" } } }).catch(() => {});
    if (madeEnq.brand) await db.marketingBrand.delete({ where: { id: madeEnq.brand.id } }).catch(() => {});
  }
});
