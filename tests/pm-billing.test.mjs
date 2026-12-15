import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { monthsName, mondayOf, playingDays, proposalFrom, retainerLine, retainerMonths, retainerWeeks, stageDue, stagePreset, wcName, weekVenue } from "../lib/pmBillingCore.ts";

// PM fee and retainer billing (12 Dec 2026): stages payable on a production milestone, a one-off payment,
// Finance › Production Management making the draft invoices (a show's stages together, a retainer a month
// with a line per playing week, dark weeks left off), and linked stages counted once in Money owed.
// ZZ Example records, removed at the end.
export default () => run("pm-billing", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  // The rules
  const kd = [{ type: "fit_up", startDate: "2099-03-01T09:00:00Z" }, { type: "press_night", startDate: "2099-03-20T19:00:00Z" }, { type: "fit_up", startDate: "2099-02-25T09:00:00Z" }];
  ok(stageDue({ milestone: "fit_up" }, kd) === "2099-02-25", "a stage on fit-up is due on the first fit-up date");
  ok(stageDue({ milestone: "press_night", offsetDays: -14 }, kd) === "2099-03-06", "…or a number of days before it");
  ok(stageDue({ milestone: "preview", dueDate: "2099-01-31" }, kd) === "2099-01-31" && stageDue({ milestone: "preview" }, kd) === null, "a milestone with no date uses the date typed, else has none");
  const one = stagePreset("one", 12500);
  ok(one.length === 1 && one[0].amount === 12500, "one payment is a single stage for the whole fee");
  ok(stagePreset("three", 1000).reduce((t, s) => t + s.amount, 0) === 1000, "the 30/40/30 split adds up");
  ok(mondayOf("2026-12-13") === "2026-12-07" && mondayOf("2026-12-07") === "2026-12-07", "weeks run Monday to Sunday");
  const run1 = { isTour: false, startDate: null, endDate: null, keyDates: [{ type: "press_night", startDate: "2026-10-06" }, { type: "get_out", startDate: "2026-11-01" }], schedule: { weekPattern: 62, matineePattern: 0 }, overrides: ["2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24"].map(date => ({ date, type: "remove" })), tourStops: [] };
  const days = playingDays(run1);
  ok(days[0] === "2026-10-06" && !days.some(x => x.startsWith("2026-10-2") && x < "2026-10-25" && x > "2026-10-19"), "playing days come from the weekly pattern, opening to get-out, with days taken off");
  const weeks = retainerWeeks(days, []);
  const dark = weeks.find(w => w.start === "2026-10-19");
  ok(weeks.length === 4 && dark && dark.performances === 0 && !dark.charge, "a week with no performances shows but isn't charged");
  ok(retainerWeeks(days, [{ weekStart: "2026-10-19", charge: true }]).find(w => w.start === "2026-10-19").charge, "…unless Finance tick it");
  const months = retainerMonths(weeks, [], "2026-12-12");
  ok(months.length === 1 && months[0].month === "2026-10" && months[0].weeks.filter(w => w.charge).length === 3, "a month's charged weeks are billed together");
  ok(retainerMonths(weeks, ["2026-10"], "2026-12-12").length === 0 && retainerMonths(weeks, [], "2026-09-30").length === 0, "a month already billed, or still to come, isn't ready");
  const tour = playingDays({ isTour: true, startDate: null, endDate: null, keyDates: [], schedule: null, overrides: [], tourStops: [{ performanceStart: "2026-11-03", performanceEnd: "2026-11-07" }, { performanceStart: "2026-11-17", performanceEnd: "2026-11-21" }] });
  const tw = retainerWeeks(tour, []);
  ok(tw.length === 3 && tw[1].performances === 0 && !tw[1].charge && tw[0].charge && tw[2].charge, "on a tour, each venue's week is charged and the travel week between isn't");
  // Lines like Finance's own invoices (INV2944, 15 Dec 2026)
  ok(wcName("2025-09-29") === "29th Sept" && wcName("2025-10-06") === "6th Oct" && wcName("2025-11-03") === "3rd Nov" && wcName("2026-06-01") === "1st June" && wcName("2026-06-22") === "22nd June" && wcName("2026-06-11") === "11th June", "weeks are written 29th Sept, 3rd Nov…");
  const stops = [{ performanceStart: "2026-11-03", performanceEnd: "2026-11-07", venue: "ZZ Nottingham Theatre Royal" }, { performanceStart: "2026-11-17", performanceEnd: "2026-11-21", venue: "ZZ Bromley Churchill" }];
  ok(weekVenue("2026-11-02", stops, null) === "ZZ Nottingham Theatre Royal" && weekVenue("2026-11-16", stops, null) === "ZZ Bromley Churchill" && weekVenue("2026-11-09", stops, "Own") === "Own", "each week's venue comes from the tour date in it, else the show's own");
  ok(retainerLine("2025-09-29", "Nottingham Theatre Royal", 6) === "Production Management Retainer\nW/C 29th Sept - Nottingham Theatre Royal", "a line reads like INV2944");
  ok(monthsName(["2025-11", "2025-09", "2025-10"]) === "September to November 2025" && monthsName(["2025-12", "2026-01"]) === "December 2025 to January 2026" && monthsName(["2025-10"]) === "October 2025", "several months are named as a range");

  // Reading the contract: what the AI finds becomes stages for Finance to check
  let pr = proposalFrom({ pmFee: 40000, currency: "GBP", retainerWeekly: 600, notes: null, stages: [
    { label: "On signing", amount: null, percent: 25, milestone: null, offsetDays: null, date: "2027-01-05", trigger: "on signature" },
    { label: "Fit-up", amount: null, percent: 50, milestone: "fit_up", offsetDays: -7, date: null, trigger: "one week before fit-up" },
    { label: "Opening", amount: 10000, percent: null, milestone: "opening_gala", offsetDays: null, date: null, trigger: "on the gala opening" },
  ] });
  ok(pr.stages.map(x => x.amount).join() === "10000,20000,10000" && pr.retainerWeekly === 600, "percentages become amounts, and the retainer comes through");
  ok(pr.stages[1].milestone === "fit_up" && pr.stages[1].offsetDays === -7 && pr.stages[0].dueDate === "2027-01-05", "milestones, days before and fixed dates are kept");
  ok(pr.stages[2].milestone === null && pr.warnings.some(w => w.includes("Opening") && w.includes("gala")), "a milestone the Hub doesn't know is dropped, with the contract's words to choose from");
  pr = proposalFrom({ pmFee: 15000, currency: "EUR", retainerWeekly: null, notes: null, stages: [] });
  ok(pr.stages.length === 1 && pr.stages[0].amount === 15000 && pr.warnings.some(w => w.includes("EUR")) && pr.warnings.some(w => w.includes("one fee")), "a one-off fee becomes one stage; another currency is flagged");
  pr = proposalFrom({ pmFee: 10000, currency: "GBP", retainerWeekly: null, notes: null, stages: [{ label: "A", amount: 3000, percent: null, milestone: "preview", offsetDays: 0, date: null, trigger: null }] });
  ok(pr.warnings.some(w => w.includes("add up")), "stages that don't add up to the fee are flagged");

  // Through the Hub
  const [free, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
  const tag = crypto.randomBytes(3).toString("hex");
  const json = r => r.json().catch(() => ({}));
  const made = { prod: null, client: null, ent: null };
  try {
    made.ent = await db.entity.create({ data: { name: `ZZ Example PM Co ${tag}` } });
    made.client = await db.client.create({ data: { name: `ZZ Example Producer ${tag}`, type: "promoter" } });
    made.prod = await db.production.create({ data: { name: `ZZ Example Show ${tag}`, venue: "ZZ Example Theatre", type: "Musical", entityId: made.ent.id, bdClientId: made.client.id } });
    const pid = made.prod.id;
    await db.productionKeyDate.createMany({ data: [
      { productionId: pid, type: "fit_up", startDate: new Date("2099-03-01T09:00:00Z") },
      { productionId: pid, type: "press_night", startDate: new Date("2026-10-06T19:00:00Z") },
      { productionId: pid, type: "get_out", startDate: new Date("2026-11-01T09:00:00Z") },
    ] });
    await db.performanceSchedule.create({ data: { productionId: pid, weekPattern: 62, matineePattern: 0 } });
    await db.performanceDateOverride.createMany({ data: ["2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24"].map(date => ({ productionId: pid, date, type: "remove" })) });
    const put = (who, body) => who(`/api/productions/${pid}/fee`, { method: "PUT", body: JSON.stringify(body) });

    ok((await put(m, { pmFee: 1000, stages: [] })).status === 403, "only Finance set up a PM fee");
    ok((await f(`/api/productions/${pid}/fee`)).status === 403, "a freelancer can't see it");
    let r = await put(a, { pmFee: 30000, stages: [{ label: "Deposit", amount: 9000, dueDate: "2099-01-10" }, { label: "Fit-up", amount: 12000, milestone: "fit_up" }, { label: "Previews", amount: 9000, milestone: "preview" }] });
    ok(r.status === 400 && (await json(r)).error?.includes("no first preview date"), "a milestone the show has no date for needs a date typed");
    r = await put(a, { pmFee: 30000, retainerWeekly: 750, stages: [{ label: "Deposit", amount: 9000, dueDate: "2099-01-10" }, { label: "Fit-up", amount: 12000, milestone: "fit_up" }, { label: "Previews", amount: 9000, milestone: "preview", dueDate: "2099-03-15" }] });
    let fee = await json(r);
    ok(r.status === 200 && fee.stages[1].dueDate?.startsWith("2099-03-01") && fee.stages[2].dueDate?.startsWith("2099-03-15") && fee.retainerWeekly === 750, "Finance saves stages on milestones and a weekly retainer");
    // The fit-up moves: the stage follows
    const fit = await db.productionKeyDate.findFirst({ where: { productionId: pid, type: "fit_up" } });
    await a(`/api/key-dates/${fit.id}`, { method: "PUT", body: JSON.stringify({ type: "fit_up", startDate: "2099-03-08" }) });
    ok((await db.feeStage.findFirst({ where: { productionId: pid, label: "Fit-up" } })).dueDate.toISOString().startsWith("2099-03-08"), "when the fit-up moves, its stage's date follows");

    let list = await json(await a("/api/finance/pm-billing"));
    ok(!list.others?.some(o => o.id === pid) && Array.isArray(list.others), "+ Add a show's fee lists the shows without one, not this one");
    let show = list.shows?.find(s => s.id === pid);
    ok(show && show.toInvoice === 3 && show.months.length === 1 && show.months[0].amount === 2250, "Production Management lists the stages to invoice and October's retainer (3 weeks, dark week left off)");
    ok((await m("/api/finance/pm-billing")).status === 403, "it's Finance only");

    r = await a("/api/finance/pm-billing", { method: "POST", body: JSON.stringify({ action: "stages", productionId: pid }) });
    const res = await json(r);
    const stages = await db.feeStage.findMany({ where: { productionId: pid }, orderBy: { sortOrder: "asc" }, include: { invoice: { include: { lines: true } } } });
    ok(r.status === 200 && res.made === 3 && stages.every(s => s.invoice?.status === "draft"), "Make the invoices makes a draft for each stage");
    ok(stages[1].invoice.dueDate.toISOString().startsWith("2099-03-08") && stages[1].invoice.clientId === made.client.id && stages[1].invoice.entityId === made.ent.id && stages[1].invoice.lines[0].nominalCode === "4000" && stages[1].invoice.netAmount === 12000, "each is for the show's client and company, due on its stage's date, coded 4000");
    ok((await json(await a("/api/finance/pm-billing", { method: "POST", body: JSON.stringify({ action: "stages", productionId: pid }) }))).error === "Nothing left to invoice", "pressing it again makes no more");
    r = await put(a, { pmFee: 30000, retainerWeekly: 750, stages: [{ id: stages[0].id, label: "Deposit", amount: 5000 }, { id: stages[1].id, label: "Fit-up", amount: 12000 }, { id: stages[2].id, label: "Previews", amount: 9000 }] });
    ok(r.status === 400 && (await json(r)).error?.includes("change the amount on the invoice"), "an invoiced stage's amount can't be changed on the fee");

    // Money owed counts the invoice once it's issued, not the stage as well
    await db.companyInvoice.update({ where: { id: stages[0].invoice.id }, data: { status: "sent", number: `ZZPM${tag}`, issueDate: new Date() } });
    await db.feeStage.update({ where: { id: stages[0].id }, data: { invoicedAt: new Date() } }); // as an old hand-marked one would be
    const owed = await json(await a("/api/finance/money-owed"));
    const rows = (owed.rows ?? owed).filter?.(x => String(x.production ?? "").includes(tag) || String(x.reference ?? "").includes(tag)) ?? [];
    ok(rows.length === 1 && rows[0].kind === "inv", "Money owed shows the issued invoice once, not the stage too");

    // The retainer: a dark week ticked, then October's invoice
    await a("/api/finance/pm-billing", { method: "POST", body: JSON.stringify({ action: "week", productionId: pid, weekStart: "2026-10-19", charge: true }) });
    show = (await json(await a("/api/finance/pm-billing"))).shows.find(s => s.id === pid);
    ok(show.months[0].amount === 3000, "ticking the dark week adds it");
    r = await a("/api/finance/pm-billing", { method: "POST", body: JSON.stringify({ action: "retainer", productionId: pid, month: "2026-10" }) });
    const ret = await json(r);
    const rinv = await db.companyInvoice.findUnique({ where: { id: ret.invoiceId ?? 0 }, include: { lines: true } });
    ok(r.status === 200 && rinv?.lines.length === 4 && rinv.lines.every(l => l.nominalCode === "4001" && l.unitPrice === 750) && rinv.lines.some(l => l.description.includes("no performances")), "October's retainer is one invoice, a line per week, coded 4001");
    ok((await a("/api/finance/pm-billing", { method: "POST", body: JSON.stringify({ action: "retainer", productionId: pid, month: "2026-10" }) })).status === 400, "a month can't be billed twice");
    await db.companyInvoice.delete({ where: { id: rinv.id } });
    show = (await json(await a("/api/finance/pm-billing"))).shows.find(s => s.id === pid);
    ok(show.months.some(x => x.month === "2026-10"), "deleting the draft puts the month back to bill");
    ok(rinv.lines.some(l => l.description === "Production Management Retainer\nW/C 5th Oct - ZZ Example Theatre"), "each line says the week and where the show was");
    // Several months on one invoice, like INV2944
    await db.performanceDateOverride.create({ data: { productionId: pid, date: "2026-11-10", type: "add" } });
    show = (await json(await a("/api/finance/pm-billing"))).shows.find(s => s.id === pid);
    ok(show.months.map(x => x.month).join() === "2026-10,2026-11", "October and November are both waiting");
    r = await a("/api/finance/pm-billing", { method: "POST", body: JSON.stringify({ action: "retainer", productionId: pid, month: "all" }) });
    const all = await json(r);
    const ainv = await db.companyInvoice.findUnique({ where: { id: all.invoiceId ?? 0 }, include: { lines: true } });
    ok(r.status === 200 && ainv?.lines.length === 5 && ainv.lines.some(l => l.description.includes("W/C 9th Nov")) && ainv.description.includes("October to November 2026"), "one invoice for all the months still to bill, a line per week");
    ok((await db.retainerBill.count({ where: { invoiceId: ainv.id } })) === 2, "both months are marked billed by it");
    show = (await json(await a("/api/finance/pm-billing"))).shows.find(s => s.id === pid);
    ok(show.months.length === 0 && show.billed.length === 2, "nothing left to bill");
    ok((await a("/api/finance/pm-billing", { method: "POST", body: JSON.stringify({ action: "retainer", productionId: pid, month: "2026-11" }) })).status === 400, "a month on the joint invoice can't be billed again");
    await db.companyInvoice.delete({ where: { id: ainv.id } });
    // The PM contract: Finance upload it, kept with the fee (not in documents), PSG staff only
    const up = (who, name, type, body) => { const fd = new FormData(); fd.append("file", new Blob([body], { type }), name); fd.append("read", "0"); return fetch(`${BASE}/api/productions/${pid}/fee/contract`, { method: "POST", body: fd, headers: { cookie: who.cookie } }); };
    ok((await up(m, "contract.txt", "text/plain", "PM fee £30,000")).status === 403, "only Finance upload the contract");
    ok((await up(a, "contract.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "x")).status === 400, "a spreadsheet isn't a contract");
    r = await up(a, `ZZ contract ${tag}.txt`, "text/plain", "PM fee £30,000 payable 30/40/30");
    ok(r.status === 200 && (await json(r)).contract?.name?.includes(tag), "Finance upload the contract");
    ok((await db.productionDocument.count({ where: { productionId: pid } })) === 0, "it isn't put in the production's documents");
    r = await a(`/api/productions/${pid}/fee/contract`);
    ok(r.status === 200 && (await r.text()).includes("30/40/30") && r.headers.get("content-disposition")?.startsWith("attachment"), "PSG staff open it (a text file downloads)");
    ok((await f(`/api/productions/${pid}/fee/contract`)).status === 403, "a freelancer can't open it");
    fee = await json(await a(`/api/productions/${pid}/fee`));
    ok(fee.contract?.name?.includes(tag), "the fee shows the contract");
    ok((await a(`/api/productions/${pid}/fee/contract`, { method: "DELETE" })).status === 200 && (await a(`/api/productions/${pid}/fee/contract`)).status === 404, "Finance can remove it");

    // A show with no client can't be invoiced
    await db.production.update({ where: { id: pid }, data: { bdClientId: null } });
    ok((await json(await a("/api/finance/pm-billing", { method: "POST", body: JSON.stringify({ action: "retainer", productionId: pid, month: "2026-10" }) }))).error?.includes("its client"), "a show needs its client before invoicing");
  } finally {
    if (made.prod) {
      const invs = await db.companyInvoice.findMany({ where: { productionId: made.prod.id }, select: { id: true } });
      await db.companyInvoice.deleteMany({ where: { id: { in: invs.map(i => i.id) } } });
      await db.production.delete({ where: { id: made.prod.id } });
    }
    if (made.client) await db.client.delete({ where: { id: made.client.id } });
    if (made.ent) await db.entity.delete({ where: { id: made.ent.id } });
    ok(!(await db.production.count({ where: { name: { endsWith: tag } } })) && !(await db.companyInvoice.count({ where: { production: { endsWith: tag } } })), "nothing left behind");
  }
});
