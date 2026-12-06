import { run, BASE } from "./lib.mjs";
import { awardInput, reminderDue, deadlineLabel, entryPrompt, cleanEntry, entryInput, matchCaseStudies, packFigures, packPhoto, ENTRY_SYSTEM } from "../lib/marketingAwardsCore.ts";

// Marketing stage 3d-3 (6 Dec 2026): award entries and the tender marketing pack. Claude isn't
// called ("Draft with the bot" is only checked for who may press it and what it refuses); the Hub
// never submits an entry anywhere. Every record made here is removed at the end.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

export default () => run("marketing-awards", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Ma${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const now = new Date("2027-03-01T09:00:00Z");
  const inDays = n => new Date(now.getTime() + n * 86400e3);

  // ── The rules ───────────────────────────────────────────────────────────
  ok("error" in awardInput({}) && "error" in awardInput({ name: "X", url: "http://award.example.test" }) && "error" in awardInput({ name: "X", deadline: "nonsense" }), "an award needs a name; its page must be https and its deadline real");
  const ai = awardInput({ name: " The  Stage Awards ", url: "https://award.example.test/enter", caseStudyIds: [1, "1", 2, 3, 4, 5, 6, 7] });
  ok(ai.name === "The Stage Awards" && ai.caseStudyIds.length === 6, "names are tidied and up to 6 case studies kept");
  ok(reminderDue(inDays(20), "idea", [], now) === null && reminderDue(inDays(13), "drafting", [], now) === 14 && reminderDue(inDays(6), "drafting", [14], now) === 7 && reminderDue(inDays(1), "approved", [14, 7], now) === 2, "reminders at 14, 7 and 2 days out");
  ok(reminderDue(inDays(1), "drafting", [], now) === 2 && reminderDue(inDays(1), "drafting", [2], now) === null, "only the nearest one if several are missed, and never twice");
  ok(reminderDue(inDays(1), "entered", [], now) === null && reminderDue(inDays(-1), "drafting", [], now) === null && reminderDue(null, "drafting", [], now) === null, "none once it's entered, after the deadline, or with no deadline");
  ok(deadlineLabel(inDays(3), now) === "3 days left" && deadlineLabel(inDays(-1), now) === "Closed" && deadlineLabel(null, now) === "No deadline set", "deadlines are said plainly");
  const p = entryPrompt({ brand: "PSG", voice: null, award: "Best Production Company", category: null, questions: "Q1 Tell us about your year (300 words)", caseStudies: ["Case study: Big Show, for a festival client."], figures: ["40 Google reviews, averaging 4.9 out of 5"], facts: null });
  ok(/Q1 Tell us about your year \(300 words\)/.test(p) && /Big Show/.test(p) && /40 Google reviews/.test(p), "the bot is given the questions, the case studies and our figures");
  ok(/Use only the facts you're given/.test(ENTRY_SYSTEM) && /Never invent/.test(ENTRY_SYSTEM) && /gaps/.test(ENTRY_SYSTEM), "and told never to invent anything, and to say what's missing");
  const ce = cleanEntry({ answers: [{ question: "Q1", answer: "A good long answer about the year we had." }, { question: "Q2", answer: "short" }, "junk"], gaps: ["Q2 needs figures", 5] });
  ok(ce.answers.length === 1 && ce.gaps.join() === "Q2 needs figures" && cleanEntry({ answers: [] }) === null, "the bot's draft is checked");
  ok("error" in entryInput("x") && entryInput([{ question: " Q ", answer: " A " }, { question: "", answer: "" }]).length === 1, "an entry typed in is tidied");
  const cases = [
    { id: 1, title: "Summer festival main stage", sectors: "festival, outdoor", whatWeDid: "Staging and crew", venue: "Hyde Park", startDate: "2025-07-01" },
    { id: 2, title: "Pantomime set", sectors: "theatre", whatWeDid: "Built the set", venue: "Lyceum", startDate: "2024-12-01" },
    { id: 3, title: "Old festival", sectors: "festival", whatWeDid: "Crew", venue: null, startDate: "2019-07-01", archived: true },
  ];
  const m = matchCaseStudies({ title: "Outdoor festival staging", summary: "Main stage for a summer festival", buyer: null, venue: null }, cases);
  ok(m.map(c => c.id).join() === "1", "the case studies that match the tender best, never archived ones or ones that don't match");
  ok(packFigures({ reviews: { count: 40, average: 4.9 }, followers: [{ channel: "linkedin", followers: 1200 }, { channel: "instagram", followers: 0 }] }).join(" | ") === "40 Google reviews, averaging 4.9 out of 5 | 1,200 LinkedIn followers" && !packFigures({ reviews: { count: 0, average: null }, followers: [] }).length, "only figures we have go in the pack");
  ok(packPhoto({ kind: "photo", rights: "cleared", fileMime: "image/jpeg" }) && !packPhoto({ kind: "photo", rights: "awaiting_client", fileMime: "image/jpeg" }) && !packPhoto({ kind: "photo", rights: "cleared", fileMime: "image/webp" }), "only photos the client has cleared go in a pack");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const brand = await db.marketingBrand.findFirst({ where: { approvers: { none: {} } }, orderBy: { id: "asc" }, select: { id: true } });
  const started = new Date();
  const made = { cases: [], assets: [], tender: null };
  try {
    const a = await login(admin.email);
    const mb = await login(member.email);
    ok((await mb("/api/marketing/awards")).status === 403 && (await mb("/api/marketing/tender-pack")).status === 403, "people without Marketing can't see awards or tender packs");
    ok(!!brand, "a brand with no named approvers (admins approve) to test with");
    if (!brand) return;

    const cs = await db.caseStudy.create({ data: { title: `${tag} Summer festival main stage`, sectors: "festival, outdoor", whatWeDid: "Main stage staging and crew for three days.", results: "Ran on time.", okToName: false, client: "Secret Client Ltd" } });
    made.cases.push(cs.id);
    let r = await send(a, "/api/marketing/awards", "POST", { brandId: brand.id, name: `${tag} Best Production Company`, category: "Production", deadline: new Date(Date.now() + 5 * 86400e3).toISOString(), questions: "Q1 Tell us about your year", caseStudyIds: [cs.id] });
    const aw = await json(r);
    ok(r.status === 201 && aw.status === "idea" && aw.caseStudyIds.join() === String(cs.id), "an award is added");
    const list = await json(await a("/api/marketing/awards"));
    ok(list.awards.some(x => x.id === aw.id) && list.caseStudies.some(c => c.id === cs.id && /not cleared to name/.test(c.title)), "it's listed, with case studies to choose (uncleared clients flagged)");
    ok((await send(a, `/api/marketing/awards/${aw.id}`, "PATCH", { action: "approve" })).status === 409, "there's nothing to approve until the entry's written");
    const base = { brandId: brand.id, name: `${tag} Best Production Company`, category: "Production", deadline: aw.deadline, questions: "Q1 Tell us about your year", caseStudyIds: [cs.id] };
    r = await send(a, `/api/marketing/awards/${aw.id}`, "PUT", { ...base, entry: [{ question: "Q1 Tell us about your year", answer: "We built the main stage for a summer festival and ran it for three days." }] });
    const ed = await json(r);
    ok(r.status === 200 && ed.status === "drafting" && ed.entry.length === 1, "the entry is written and saved");
    r = await a(`/api/marketing/awards/${aw.id}/pdf`);
    ok(r.status === 200 && r.headers.get("content-type") === "application/pdf" && (await r.text()).startsWith("%PDF"), "the entry comes as a PDF");
    ok((await send(a, `/api/marketing/awards/${aw.id}`, "PATCH", { action: "entered" })).status === 409, "it can't be marked entered before it's approved");
    r = await send(a, `/api/marketing/awards/${aw.id}`, "PATCH", { action: "approve" });
    ok(r.status === 200 && (await json(r)).status === "approved", "the approver approves it");
    r = await send(a, `/api/marketing/awards/${aw.id}`, "PUT", { ...base, entry: [{ question: "Q1 Tell us about your year", answer: "A changed answer about the main stage we built this summer." }] });
    ok((await json(r)).status === "drafting", "changed after approval, it goes back to be approved again");
    // Only on CI, where the server has no Claude key: locally the dev server has one, and this would be a paid call.
    if (process.env.CI) ok((await send(a, `/api/marketing/awards/${aw.id}`, "PATCH", { action: "draft" })).status === 503, "without Claude set up, the bot says so (it isn't called in tests)");
    await send(a, `/api/marketing/awards/${aw.id}`, "PATCH", { action: "approve" });
    r = await send(a, `/api/marketing/awards/${aw.id}`, "PATCH", { action: "entered" });
    ok(r.status === 200 && (await json(r)).status === "entered", "someone enters it on the organiser's site and marks it entered");
    ok((await send(a, `/api/marketing/awards/${aw.id}`, "PUT", { ...base, entry: [{ question: "Q", answer: "Too late now to change this answer." }] })).status === 409, "once entered, the entry can't change");
    r = await send(a, `/api/marketing/awards/${aw.id}`, "PATCH", { action: "result", outcome: "won" });
    ok(r.status === 200 && (await json(r)).status === "won", "and the result is kept");

    // Reminders: a new award due in 5 days gets the 7-day one, once
    const secret = process.env.NOTIFY_SECRET;
    if (secret) {
      r = await send(a, "/api/marketing/awards", "POST", { brandId: brand.id, name: `${tag} Reminder award`, deadline: new Date(Date.now() + 5 * 86400e3).toISOString() });
      const rem = await json(r);
      await fetch(`${BASE}/api/notify/daily?feeds=0`, { method: "POST", headers: { "x-notify-secret": secret } });
      await fetch(`${BASE}/api/notify/daily?feeds=0`, { method: "POST", headers: { "x-notify-secret": secret } });
      const n = await db.notification.count({ where: { userId: admin.id, createdAt: { gte: started }, title: { startsWith: `${tag} Reminder award` } } });
      ok(n === 1 && JSON.parse((await db.marketingAward.findUnique({ where: { id: rem.id } })).remindersSent).join() === "7", "the approvers are reminded before the deadline, once");
    } else results.push("PASS  reminders skipped: NOTIFY_SECRET isn't set here (it is in CI)");

    // The tender pack
    made.tender = (await db.tender.create({ data: { title: `${tag} Outdoor festival staging`, summary: "Main stage for a summer festival", createdById: admin.id } })).id;
    const good = await db.marketingAsset.create({ data: { title: `${tag} cleared`, kind: "photo", brandId: brand.id, rights: "cleared", fileName: "a.png", fileMime: "image/png", fileSize: 68, fileData: PNG } });
    const notYet = await db.marketingAsset.create({ data: { title: `${tag} waiting`, kind: "photo", brandId: brand.id, rights: "awaiting_client", fileName: "b.png", fileMime: "image/png", fileSize: 68, fileData: PNG } });
    made.assets.push(good.id, notYet.id);
    ok((await json(await a("/api/marketing/tender-pack"))).tenders.some(t => t.id === made.tender), "the tenders are there to choose from");
    const pk = await json(await a(`/api/marketing/tender-pack?tenderId=${made.tender}&brandId=${brand.id}`));
    ok(pk.cases.some(c => c.id === cs.id && c.chosen) && pk.photos.some(p => p.id === good.id) && !pk.photos.some(p => p.id === notYet.id), "the matching case study is ticked, and only cleared photos are offered");
    r = await send(a, "/api/marketing/tender-pack", "POST", { tenderId: made.tender, brandId: brand.id, caseIds: [cs.id], photoIds: [good.id, notYet.id], intro: "Theatre and live events, from design to delivery." });
    const pdf = r.status === 200 ? await r.text() : "";
    ok(r.headers.get("content-type") === "application/pdf" && pdf.startsWith("%PDF") && !pdf.includes("Secret Client"), "the pack comes as a PDF, never naming a client who hasn't said OK");
    ok((await db.marketingAudit.count({ where: { channel: "tender_pack", title: `${tag} Outdoor festival staging` } })) === 1, "making a pack is noted");
    ok((await send(a, "/api/marketing/tender-pack", "POST", { tenderId: 999999999, brandId: brand.id })).status === 404, "a tender you can't see can't be packed");
    ok((await send(a, `/api/marketing/awards/${aw.id}`, "DELETE")).status === 200, "an award can be removed");
  } finally {
    await db.marketingAward.deleteMany({ where: { name: { startsWith: tag } } });
    await db.notification.deleteMany({ where: { createdAt: { gte: started }, title: { startsWith: tag } } });
    await db.marketingAudit.deleteMany({ where: { title: { startsWith: tag }, at: { gte: started } } });
    if (made.assets.length) await db.marketingAsset.deleteMany({ where: { id: { in: made.assets } } });
    if (made.tender) await db.tender.delete({ where: { id: made.tender } }).catch(() => {});
    if (made.cases.length) await db.caseStudy.deleteMany({ where: { id: { in: made.cases } } });
  }
});
