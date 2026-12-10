import { BASE, run } from "./lib.mjs";
import { RISK_LIBRARY, blankCpp, copyForVenue, cppProblems, cppStatus, readCpp } from "../lib/hsCppCore.ts";
import { PHASES, canStep, highRas, msProblems, nextShowRef, packStatus, ramsFileProblem, readSteps, readersToAdd, sendProblems, sendWarnings, shortRef, venueRams, venueSent, writeProblems } from "../lib/hsShowCore.ts";

// Group Health & Safety, stage 7 (11 Dec 2026): show RAMS. A show's H&S pack holds risk assessments by
// phase, copied from the library or show-specific; it's written by the show's team, reviewed by PSG's
// competent person, countersigned by a director (who must agree the extra actions on anything still
// High), and any change takes the sign-off off. Part 2: each venue's own RAMS, the pack sent to venues,
// an outside consultant's uploaded RAMS, the whole-pack export and the read list (crew sign in the crew
// app). No email is sent: only refusals and "by hand". Own test data ("ZZ SP"), removed at the end.
export default () => run("hs-show-packs", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

  // ── The plain rules ──
  ok(PHASES.map(p => p.key).join() === "get_in,rehearsals,tech,performances,get_out,touring", "six phases, get-in to touring");
  ok(nextShowRef(3, "get_in", []) === "SP3 1.01" && nextShowRef(3, "get_in", ["SP3 1.01", "SP3 1.02", "SP3 4.01"]) === "SP3 1.03" && nextShowRef(3, "performances", ["SP3 1.01"]) === "SP3 4.01", "show refs run per phase");
  ok(shortRef("SP3 1.02") === "1.2" && shortRef("TWS 01.01") === "TWS 01.01", "method statements quote the short ref");
  ok(packStatus({ writtenAt: null }) === "draft" && packStatus({ writtenAt: 1 }) === "review" && packStatus({ writtenAt: 1, reviewedAt: 1 }) === "countersign" && packStatus({ writtenAt: 1, reviewedAt: 1, counterAt: 1 }) === "signed", "status follows the sign-off");
  const full = { ref: "SP1 1.01", title: "Loading", status: "draft", location: "Dock", description: "Unloading trucks", affected: { employees: true, contractors: true, public: false, visitors: false, pregnant: false, young: false },
    hazards: [{ hazard: "Falling load", effects: "Crush", likelihood: 4, severity: 4, controls: "Tail-lift with two people", furtherAction: null, revisedLikelihood: 1, revisedSeverity: 4, actionOwner: null, actionDue: null, severityReason: null }] };
  ok(writeProblems([]).length === 1 && writeProblems([full]).length === 0, "a pack needs at least one RA, and a complete one passes");
  ok(writeProblems([{ ...full, status: "to_write" }])[0].includes("still to write"), "one still to write stops it");
  ok(writeProblems([{ ...full, hazards: [{ ...full.hazards[0], revisedLikelihood: 3, revisedSeverity: 3, furtherAction: "Monitor" }] }])[0].includes("still Medium"), "Medium after controls needs a real action (\"Monitor\" alone refused)");
  ok(highRas([full]).length === 0 && highRas([{ ...full, hazards: [{ ...full.hazards[0], revisedLikelihood: 4 }] }]).length === 1, "16 after controls counts as still High");
  ok(canStep("written", { userId: 1, admin: false, hsEditor: false }, { competentUserId: null }) && !canStep("reviewed", { userId: 1, admin: false, hsEditor: false }, { competentUserId: 2 }) && canStep("reviewed", { userId: 2, admin: false, hsEditor: false }, { competentUserId: 2 }) && !canStep("countersign", { userId: 2, admin: false, hsEditor: true }, { competentUserId: 2 }) && canStep("countersign", { userId: 3, admin: true, hsEditor: false }, { competentUserId: null }), "the show's team writes, the competent person reviews, only a director countersigns");

  ok(readSteps([{ title: "Unload", who: "Crew chief" }, { title: "", detail: "", who: "" }]).length === 1 && readSteps("not json").length === 0, "method statement steps are tidied");
  ok(msProblems({ title: "Get-in", steps: [], raIds: [], ppe: null }).length === 3 && msProblems({ title: "Get-in", steps: [{ title: "Unload", detail: "", who: "" }], raIds: [1], ppe: "Boots" })[0].includes("who does it") && msProblems({ title: "Get-in", steps: [{ title: "Unload", detail: "", who: "Crew chief" }], raIds: [1], ppe: "Boots" }).length === 0, "a method statement needs its steps with who does each, linked RAs and PPE");
  ok(writeProblems([full], undefined, [{ number: 1, title: "Get-in", steps: [], raIds: [], ppe: null }])[0].startsWith("MS 1 Get-in"), "the pack waits for its method statements to be complete");

  // Construction Phase Plans
  const b0 = blankCpp();
  ok(b0.principalDesigner === "As client" && b0.principalContractor === "As client" && b0.work.length === 2 && b0.zoneRules.length === 6 && b0.team.some(t => t.cdm === "Functions of client"), "a new plan starts from PSG's CPP template");
  ok(readCpp("rubbish").jobName === "" && readCpp({ f10: "maybe" }).f10 === "" && readCpp({ risks: [{ activity: "" }] }).risks.length === 0, "a stored plan is read safely");
  ok(cppProblems(b0).length >= 6, "a blank plan can't be signed");
  const filled = { ...b0, jobName: "Show", client: "[Producer Ltd]", getIn: "Mon 12 Jan", getOut: "Sat 24 Jan", location: "[Venue 1]", compiledBy: "[PM]", team: [{ role: "Production managers", who: "[PM]", cdm: "Functions of client" }], welfare: "Venue welfare", keyRisks: ["Work at height"], f10: "no", risks: [RISK_LIBRARY[0]] };
  ok(cppProblems(filled).length === 0 && cppProblems({ ...filled, risks: [{ ...RISK_LIBRARY[0], needTo: [] }] }).length === 1, "complete, it can be signed; a risk needs what you need to do");
  const copied = copyForVenue({ ...filled, venueNotes: "Dock is narrow" }, { location: "[Venue 2]", getIn: "Mon 26 Jan", getOut: "Sat 31 Jan" });
  ok(copied.location === "[Venue 2]" && copied.getIn === "Mon 26 Jan" && copied.venueNotes === "" && copied.risks.length === 1 && copied.team[0].who === "[PM]", "copied to the next venue: its own place and dates, the rest kept");
  ok(cppStatus({ clientAt: null }) === "draft" && cppStatus({ clientAt: 1 }) === "review" && cppStatus({ clientAt: 1, reviewedAt: 1, counterAt: 1 }) === "signed", "plan status follows its sign-off");

  // Part 2 rules
  ok(venueRams({ askedAt: null, receivedAt: null }) === "not_asked" && venueRams({ askedAt: 1, receivedAt: null }) === "asked" && venueRams({ askedAt: null, receivedAt: 1 }) === "received", "a venue's RAMS: not asked, asked, received");
  const t1 = "2027-01-01T10:00:00Z", t2 = "2027-01-05T10:00:00Z";
  ok(venueSent({ sentAt: null, sentCounterAt: null }, t1) === "not_sent" && venueSent({ sentAt: t1, sentCounterAt: t1 }, t1) === "sent" && venueSent({ sentAt: t1, sentCounterAt: t1 }, t2) === "resend" && venueSent({ sentAt: t1, sentCounterAt: t1 }, null) === "resend", "sent, or changed since it went: send again");
  ok(sendProblems({ writtenAt: 1, reviewedAt: 1, counterAt: null }).length === 1 && sendProblems({ writtenAt: 1, reviewedAt: 1, counterAt: 1 }).length === 0, "only a countersigned pack goes to venues");
  ok(sendWarnings(null).length === 1 && sendWarnings({ status: "review" })[0].includes("isn't signed") && sendWarnings({ status: "signed" }).length === 0, "a venue's unsigned plan is a warning, not a stop");
  ok(readersToAdd([{ userId: 5, crewId: null }, { userId: null, crewId: 9 }], [{ userId: 5, crewId: 1, name: "A" }, { userId: null, crewId: 9, name: "B" }, { userId: 7, crewId: null, name: "C" }, { userId: 7, crewId: null, name: "C again" }]).map(x => x.name).join() === "C", "the read list adds each person once");
  ok(ramsFileProblem({ type: "application/pdf", size: 10 }) === null && ramsFileProblem({ type: "text/html", size: 10 }) && ramsFileProblem({ type: "application/pdf", size: 16 * 1024 * 1024 }) && ramsFileProblem({ type: "image/png", size: 0 }), "RAMS uploads: PDF, Word or a photo, up to 15 MB");
  ok(writeProblems([], undefined, [], 0)[0].includes("consultant") && writeProblems([], undefined, [], 1).length === 0 && writeProblems([{ ...full, status: "to_write" }], undefined, [], 1).length === 1, "with an outside consultant their uploaded RAMS stand in for the RAs");

  const made = { prod: null, venues: [], crewUser: null, crew: null };
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    made.prod = await db.production.create({ data: { name: "ZZ SP Show", type: "musical", isTour: true } });
    const pid = made.prod.id;
    for (const [n, day] of [[1, "2027-01-12"], [2, "2027-01-26"]]) {
      const v = await db.venue.create({ data: { name: `ZZ SP Venue ${n}`, type: "theatre", city: "Leeds" } });
      made.venues.push(v);
      await db.tourStop.create({ data: { productionId: pid, venueId: v.id, stopNumber: n, loadInDate: new Date(`${day}T08:00:00Z`), endDate: new Date(new Date(`${day}T08:00:00Z`).getTime() + 5 * 86400e3) } });
    }

    ok((await f("/api/hs/show-packs")).status === 403, "Show RAMS and CPPs is for Hub staff");
    let page = await json(await a("/api/hs/show-packs"));
    ok(page.library.length >= 10 && page.library.some(l => l.title === "Loading trucks" && l.phases === "Get-in, get-out"), "the library starts with the show activities");
    ok(page.productions.some(p => p.id === pid), "a production without a pack can start one");
    ok((await send(m, "/api/hs/show-packs", "POST", { productionId: pid })).status === 403, "a member not on the show can't start its pack");
    ok((await json(await m(`/api/productions/${pid}/hs-pack`))).error !== undefined, "or see it");
    await db.productionTeam.create({ data: { productionId: pid, userId: member.id } });
    ok((await json(await m(`/api/productions/${pid}/hs-pack`))).pack === null, "on the show's team: no pack yet");
    let r = await send(m, "/api/hs/show-packs", "POST", { productionId: pid });
    const { id: packId } = await json(r);
    ok(r.status === 201 && packId, "the show's team starts the pack");
    ok((await json(await send(m, "/api/hs/show-packs", "POST", { productionId: pid }))).id === packId, "starting it twice gives the same pack");
    page = await json(await a("/api/hs/show-packs"));
    ok(page.packs.some(p => p.id === packId && p.status === "draft" && p.who === "PSG, no consultant") && !page.productions.some(p => p.id === pid), "it shows on Show RAMS and CPPs as a draft by PSG");

    // ── RAs by phase ──
    const lib = await db.hsRiskAssessment.create({ data: { companyId: (await db.hsCompany.findUnique({ where: { code: "PSG" } })).id, library: true, libraryPhases: "Get-in", ref: "LIB 98.01", title: "ZZ SP Loading", status: "current", description: "Unloading", affected: JSON.stringify(full.affected),
      hazards: { create: [{ sortOrder: 1, hazard: "Falling load", effects: "Crush", likelihood: 4, severity: 4, controls: "Tail-lift with two people", revisedLikelihood: 1, revisedSeverity: 4 }] } } });
    ok((await send(m, `/api/hs/show-packs/${packId}/ras`, "POST", { phase: "nope", libraryId: lib.id })).status === 400, "a phase is needed");
    r = await send(m, `/api/hs/show-packs/${packId}/ras`, "POST", { phase: "get_in", libraryId: lib.id });
    const copy = await json(r);
    const c = await db.hsRiskAssessment.findUnique({ where: { id: copy.id }, include: { hazards: true } });
    ok(r.status === 201 && c.ref === `SP${packId} 1.01` && c.packId === packId && c.phase === "get_in" && c.fromLibraryId === lib.id && c.status === "draft" && c.hazards.length === 1 && !c.library, "copied from the library into Get-in as a draft with the show's ref");
    r = await send(m, `/api/hs/show-packs/${packId}/ras`, "POST", { phase: "performances", title: "ZZ SP Heels on the rake" });
    const own = await json(r);
    ok(r.status === 201 && own.ref === `SP${packId} 4.01`, "a show-specific RA in Performances");
    const reg = await json(await a("/api/hs/ras"));
    ok(!reg.ras.some(x => x.id === copy.id || x.id === lib.id), "show RAs and the library stay out of the group register");
    let d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.phases.find(p => p.key === "get_in").ras[0]?.fromLibrary && d.phases.find(p => p.key === "performances").ras.length === 1 && d.counts.ras === 2, "the pack lists them by phase");
    const ed = await json(await m(`/api/hs/ras/${own.id}`));
    ok(ed.me?.edit === true && ed.ra.pack.productionId === pid, "the show's team can write a show RA in the editor");

    // ── Sign-off ──
    ok((await send(m, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "written" })).status === 400, "can't mark written while an RA isn't finished");
    // Fill in the show-specific one: 4×4 = 16 before, still 4×4 High after (the director must agree)
    r = await send(m, `/api/hs/ras/${own.id}`, "PUT", { title: "ZZ SP Heels on the rake", location: "Stage", description: "Dancing in heels on a raked stage", affected: full.affected,
      hazards: [{ hazard: "Ankle injury", effects: "Sprain", likelihood: 4, severity: 4, controls: "Rehearsal heels; rake briefing", revisedLikelihood: 4, revisedSeverity: 4 }] });
    ok(r.status === 200, "the show's team writes it");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.problems.length === 1 && d.problems[0].includes("location"), "the library copy still needs this show's location");
    await db.hsRiskAssessment.update({ where: { id: copy.id }, data: { location: "ZZ SP Dock" } });
    ok((await send(m, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "written" })).status === 200, "the production manager marks the pack written");
    ok((await send(m, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "reviewed" })).status === 403, "they can't review it themselves");
    ok((await send(a, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "countersign", signature: SIG })).status === 409, "it can't be countersigned before it's reviewed");
    ok((await send(a, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "reviewed" })).status === 400, "the competent person's name and qualification come first");
    ok((await send(m, `/api/hs/show-packs/${packId}`, "PATCH", { competentUserId: admin.id, competentQual: "[Qualification]" })).status === 200, "the team names PSG's competent person");
    ok((await send(a, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "send_back", note: "ZZ SP check the rake angle" })).status === 200, "the competent person sends it back with what to check");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.pack.status === "draft" && d.pack.reviewNote === "ZZ SP check the rake angle", "it's a draft again with the note");
    await send(m, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "written" });
    ok((await send(a, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "reviewed" })).status === 200, "then reviews it");
    r = await send(a, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "countersign", signature: SIG });
    ok(r.status === 409 && (await json(r)).high?.some(h => h.id === own.id), "still High after controls: the director must agree the extra actions");
    ok((await send(m, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "countersign", signature: SIG, agreeHigh: true })).status === 403, "only a director countersigns");
    ok((await send(a, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "countersign", agreeHigh: true })).status === 400, "with a signature");
    ok((await send(a, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "countersign", signature: SIG, agreeHigh: true })).status === 200, "the director agrees the extra actions and countersigns");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.pack.status === "signed" && d.pack.highAgreed && d.pack.counterSignature === undefined && d.pack.signedWithSignature, "the pack is signed (the signature isn't sent back out)");
    ok((await db.notification.count({ where: { title: { contains: "ZZ SP Show: H&S pack" } } })) >= 2, "each step tells the next person");

    // Any change takes the sign-off off
    await send(m, `/api/hs/ras/${own.id}`, "PUT", { title: "ZZ SP Heels on the rake", location: "Stage", description: "Dancing in heels on a raked stage, changed", affected: full.affected,
      hazards: [{ hazard: "Ankle injury", effects: "Sprain", likelihood: 4, severity: 4, controls: "Rehearsal heels; rake briefing", revisedLikelihood: 1, revisedSeverity: 4 }] });
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.pack.status === "draft" && !d.pack.counterAt && !d.pack.highAgreed, "changing one of its RAs takes the sign-off off");

    // ── Method statements ──
    r = await send(m, `/api/hs/show-packs/${packId}/methods`, "POST", { title: "ZZ SP Set get-in and fit-up" });
    const ms = await json(r);
    ok(r.status === 201 && ms.number === 1, "the show's team adds MS 1");
    ok((await send(m, `/api/hs/method-statements/${ms.id}/sign`, "POST", { step: "written" })).status === 400, "it can't be marked written without its steps");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.problems.some(p => p.startsWith("MS 1")), "and the pack waits for it");
    ok((await send(m, `/api/hs/method-statements/${ms.id}`, "PUT", { title: "ZZ SP Set get-in and fit-up", summary: "Unload, floor, flying", steps: [{ title: "Unload", detail: "Tail-lift with two people", who: "Crew chief" }, { title: "Floor", detail: "Lay from upstage", who: "Carpenters" }], raIds: [own.id, copy.id, lib.id], ppe: "Safety boots, gloves" })).status === 200, "they write the steps, linked RAs and PPE");
    let md = await json(await m(`/api/hs/method-statements/${ms.id}`));
    ok(md.ms.steps.length === 2 && md.ms.raIds.length === 2 && !md.ms.raIds.includes(lib.id) && md.problems.length === 0, "only the pack's own RAs can be linked");
    ok((await send(m, `/api/hs/method-statements/${ms.id}/sign`, "POST", { step: "written" })).status === 200, "marked written");
    ok((await send(m, `/api/hs/method-statements/${ms.id}/sign`, "POST", { step: "reviewed" })).status === 403 && (await send(a, `/api/hs/method-statements/${ms.id}/sign`, "POST", { step: "reviewed" })).status === 200, "the competent person reviews it");
    ok((await send(m, `/api/hs/method-statements/${ms.id}/sign`, "POST", { step: "countersign", signature: SIG })).status === 403 && (await send(a, `/api/hs/method-statements/${ms.id}/sign`, "POST", { step: "countersign", signature: SIG })).status === 200, "a director countersigns it");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    const row = d.methods.find(x => x.id === ms.id);
    ok(row?.status === "signed" && row.linked.join() === "1.1,4.1" && d.problems.length === 0, "the pack lists it signed, with its linked RAs");
    ok((await f(`/api/hs/method-statements/${ms.id}`)).status === 403, "method statements are for Hub staff");

    // ── Construction Phase Plans, one per venue ──
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.venues.length === 2 && d.venues.every(v => !v.cpp) && d.venues[0].venueName === "ZZ SP Venue 1" && /Jan 2027/.test(d.venues[0].getIn), "the pack lists each tour venue with its get-in");
    const [s1, s2] = d.venues.map(v => v.tourStopId);
    r = await send(m, `/api/hs/show-packs/${packId}/cpps`, "POST", { tourStopId: s1 });
    const cpp1 = await json(r);
    ok(r.status === 201, "the show's team starts the plan for the first venue");
    ok((await send(m, `/api/hs/show-packs/${packId}/cpps`, "POST", { tourStopId: s1 })).status === 400 && (await send(m, `/api/hs/show-packs/${packId}/cpps`, "POST", { tourStopId: 999999 })).status === 400, "one plan per venue, and only the show's venues");
    let cd = await json(await m(`/api/hs/cpps/${cpp1.id}`));
    ok(cd.cpp.data.jobName === "ZZ SP Show" && cd.cpp.data.location.startsWith("ZZ SP Venue 1") && /12 Jan 2027/.test(cd.cpp.data.getIn) && cd.cpp.data.principalDesigner === "As client" && cd.problems.length > 0, "filled in from the production and the venue");
    ok((await send(m, `/api/hs/cpps/${cpp1.id}/sign`, "POST", { step: "client", signature: SIG })).status === 400, "it can't be signed until it's complete");
    const data1 = { ...cd.cpp.data, client: "[Producer Ltd]", team: [{ role: "Production managers", who: "[PM]", cdm: "Functions of client" }], welfare: "ZZ SP venue welfare", keyRisks: ["Work at height"], f10: "no", risks: [RISK_LIBRARY[2]] };
    ok((await send(m, `/api/hs/cpps/${cpp1.id}`, "PUT", { data: data1 })).status === 200, "they fill it in");
    ok((await send(m, `/api/hs/cpps/${cpp1.id}/sign`, "POST", { step: "client", signature: SIG })).status === 400, "the client representative's name comes first");
    await send(m, `/api/hs/cpps/${cpp1.id}`, "PUT", { data: data1, clientRepName: "[PM], for the client", clientRepContact: "[email]" });
    ok((await send(m, `/api/hs/cpps/${cpp1.id}/sign`, "POST", { step: "client", signature: SIG })).status === 200, "the production manager signs for the client");
    ok((await send(m, `/api/hs/cpps/${cpp1.id}/sign`, "POST", { step: "reviewed" })).status === 403 && (await send(a, `/api/hs/cpps/${cpp1.id}/sign`, "POST", { step: "reviewed" })).status === 200, "PSG's competent person reviews it");
    ok((await send(m, `/api/hs/cpps/${cpp1.id}/sign`, "POST", { step: "countersign", signature: SIG })).status === 403 && (await send(a, `/api/hs/cpps/${cpp1.id}/sign`, "POST", { step: "countersign", signature: SIG })).status === 200, "a director countersigns it");
    cd = await json(await m(`/api/hs/cpps/${cpp1.id}`));
    ok(cd.cpp.status === "signed" && cd.cpp.version === 1 && cd.signatures.client && cd.venuesLeft.length === 1, "signed, version 1, one venue left");
    r = await send(m, `/api/hs/show-packs/${packId}/cpps`, "POST", { tourStopId: s2, copyFromId: cpp1.id });
    const cpp2 = await json(r);
    const cd2 = await json(await m(`/api/hs/cpps/${cpp2.id}`));
    ok(r.status === 201 && cd2.cpp.data.location.startsWith("ZZ SP Venue 2") && /26 Jan 2027/.test(cd2.cpp.data.getIn) && cd2.cpp.data.welfare === "ZZ SP venue welfare" && cd2.cpp.status === "draft", "copied to the next venue with its own place and dates");
    await send(m, `/api/hs/cpps/${cpp1.id}`, "PUT", { data: { ...data1, venueNotes: "ZZ SP dock is narrow" }, clientRepName: "[PM], for the client" });
    cd = await json(await m(`/api/hs/cpps/${cpp1.id}`));
    ok(cd.cpp.version === 2 && cd.cpp.status === "draft" && !cd.signatures.client, "a change after it's signed takes the sign-off off and is version 2");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.venues.every(v => v.cpp) && d.venues[0].cpp.version === 2, "the pack shows both venues' plans");
    ok((await f(`/api/hs/cpps/${cpp1.id}`)).status === 403, "plans are for Hub staff");

    // ── Part 2: venues ──
    const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
    const up = (who, url, fields, type = "application/pdf", name = "zz-sp.pdf") => { const fd = new FormData(); fd.set("file", new File([type === "application/pdf" ? PDF : Buffer.from("hello")], name, { type })); for (const [k, v] of Object.entries(fields)) fd.set(k, v); return fetch(BASE + url, { method: "POST", body: fd, headers: { cookie: who.cookie } }); };
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.venues[0].rams === "not_asked" && d.venues[0].sent === "not_sent", "each venue starts with nothing asked or sent");
    ok((await send(m, `/api/hs/show-packs/${packId}/venues`, "POST", { tourStopId: s1, action: "ask", to: "not an email", message: "Hi" })).status === 400, "asking a venue needs its email address");
    ok((await send(m, `/api/hs/show-packs/${packId}/venues`, "POST", { tourStopId: 999999, action: "asked_by_hand" })).status === 400, "only the show's venues");
    ok((await send(m, `/api/hs/show-packs/${packId}/venues`, "POST", { tourStopId: s1, action: "asked_by_hand" })).status === 200, "the production manager records asking the venue another way");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.venues[0].rams === "asked" && d.venues[0].askedTo === "by hand" && d.venues[1].rams === "not_asked", "venue 1 shows Asked");
    ok((await up(m, `/api/hs/show-packs/${packId}/venues/rams`, { tourStopId: String(s1) }, "text/html", "x.html")).status === 400, "a venue's RAMS must be a PDF, Word file or photo");
    ok((await up(m, `/api/hs/show-packs/${packId}/venues/rams`, { tourStopId: String(s1) })).status === 201, "the venue's RAMS are uploaded");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.venues[0].rams === "received" && d.venues[0].fileName === "zz-sp.pdf", "venue 1 shows Received");
    r = await m(`/api/hs/show-packs/${packId}/venues/rams?tourStopId=${s1}`);
    ok(r.status === 200 && Buffer.from(await r.arrayBuffer()).toString("latin1").startsWith("%PDF"), "and opens");
    ok((await f(`/api/hs/show-packs/${packId}/venues/rams?tourStopId=${s1}`)).status === 403, "venue RAMS are for Hub staff");
    ok((await send(m, `/api/hs/show-packs/${packId}/venues/rams?tourStopId=${s1}`, "DELETE")).status === 200 && (await json(await m(`/api/productions/${pid}/hs-pack`))).venues[0].rams === "asked", "taking them off goes back to Asked");
    ok((await send(m, `/api/hs/show-packs/${packId}/send`, "POST", { tourStopId: s1, to: "venue@example.test", message: "Hi", pdf: "x" })).status === 409 && (await send(m, `/api/hs/show-packs/${packId}/venues`, "POST", { tourStopId: s1, action: "sent_by_hand" })).status === 409, "the pack can't go to a venue before it's countersigned");

    // ── Part 2: an outside consultant's RAMS ──
    ok((await up(m, `/api/hs/show-packs/${packId}/files`, {})).status === 400, "consultant RAMS need the consultant named first");
    await send(m, `/api/hs/show-packs/${packId}`, "PATCH", { consultant: "ZZ SP Consultants Ltd" });
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.problems[0]?.includes("consultant"), "with a consultant named, the pack waits for their RAMS");
    r = await up(m, `/api/hs/show-packs/${packId}/files`, {});
    const cf = await json(r);
    ok(r.status === 201 && cf.id, "the consultant's RAMS are uploaded");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.files.length === 1 && d.problems.length === 0, "the pack lists the file and can be marked written");
    page = await json(await a("/api/hs/show-packs"));
    ok(page.packs.find(p => p.id === packId)?.who === "ZZ SP Consultants Ltd, uploaded", "Show RAMS and CPPs shows who wrote it, uploaded");
    r = await m(`/api/hs/show-packs/${packId}/files?fileId=${cf.id}`);
    ok(r.status === 200 && Buffer.from(await r.arrayBuffer()).toString("latin1").startsWith("%PDF"), "the consultant's file opens");

    // ── Part 2: the read list, then sign the pack off ──
    const pw = (await db.user.findUnique({ where: { id: admin.id }, select: { passwordHash: true } })).passwordHash;
    made.crewUser = await db.user.create({ data: { email: "zz-sp-crew@example.test", name: "ZZ SP Crew", role: "crew", passwordHash: pw } });
    made.crew = await db.crew.create({ data: { name: "ZZ SP Crew", discipline: "Carpenter", userId: made.crewUser.id } });
    await db.productionCrew.create({ data: { crewId: made.crew.id, productionId: pid, role: "Carpenter" } });
    r = await send(m, `/api/hs/show-packs/${packId}/readers`, "POST", { action: "sync" });
    const syncJ = await json(r);
    ok(r.status === 200 && syncJ.added === 1 && (await db.hsPackReader.count({ where: { packId, OR: [{ userId: member.id }, { crewId: made.crew.id }] } })) === 2, "the read list brings in the crew booked (the show's team came in at the first countersign)");
    ok((await json(await send(m, `/api/hs/show-packs/${packId}/readers`, "POST", { action: "sync" }))).added === 0, "once each");
    ok((await send(m, `/api/hs/show-packs/${packId}/readers`, "POST", { action: "add", name: "ZZ SP Swing", role: "Company" })).status === 201, "someone without a login is added by name");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    const swing = d.readers.find(x => x.name === "ZZ SP Swing");
    ok(d.readers.length === 3 && d.counts.readers === 3 && d.counts.read === 0, "three on the list, none signed");
    ok((await send(m, `/api/hs/show-packs/${packId}/readers`, "POST", { action: "paper", readerId: swing.id })).status === 409, "nobody signs before it's countersigned");
    await send(m, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "written" });
    await send(a, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "reviewed" });
    ok((await send(a, `/api/hs/show-packs/${packId}/sign`, "POST", { step: "countersign", signature: SIG })).status === 200, "the consultant's pack is written, reviewed and countersigned the same way");
    ok((await db.notification.count({ where: { userId: made.crewUser.id, title: { contains: "read and sign" } } })) === 1 && (await db.notification.count({ where: { userId: member.id, title: { contains: "ZZ SP Show: read and sign" } } })) >= 1, "countersigning asks everyone with a login to read and sign it");

    const cr = await login("zz-sp-crew@example.test");
    const mine = await json(await cr("/api/crew-app/hs-packs"));
    ok(mine.packs?.some(p => p.packId === packId && !p.signedAt), "the crew app lists it to read and sign");
    const view = await json(await cr(`/api/crew-app/hs-packs/${packId}`));
    ok(view.pack?.show === "ZZ SP Show" && view.pack.counts.ras === 2 && view.me.signedAt === null && view.pack.counterName !== undefined, "the crew member sees who signed it off");
    const ex = await json(await cr(`/api/crew-app/hs-packs/${packId}?export=1`));
    ok(ex.ras?.length === 2 && ex.methods.length === 1 && ex.cpps.length === 2 && ex.files.length === 1, "and gets the whole pack to read");
    ok((await f(`/api/crew-app/hs-packs/${packId}`)).status === 404 && (await send(f, `/api/crew-app/hs-packs/${packId}`, "POST")).status === 404, "someone not on the list can't see or sign it");
    ok((await send(cr, `/api/crew-app/hs-packs/${packId}`, "POST")).status === 200, "the crew member signs it in the crew app");
    ok((await send(cr, `/api/crew-app/hs-packs/${packId}`, "POST")).status === 409, "once");
    ok((await cr(`/api/hs/show-packs/${packId}/export`)).status === 403, "crew logins don't reach the staff pages");
    const myhs = await json(await m("/api/hs/me"));
    ok(myhs.toSign?.some(t => t.key === `pack${packId}` && t.status === "sign" && t.href === `/health-safety/show-rams/read/${packId}`), "My H&S lists it for the show's team");
    ok((await send(m, `/api/hs/show-packs/${packId}/readers`, "POST", { action: "paper", readerId: swing.id })).status === 200, "a paper copy is ticked off");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.counts.read === 2 && d.readers.find(x => x.name === "ZZ SP Crew").via === "hub", "two of three signed");

    // ── Part 2: export and send ──
    let x = await json(await m(`/api/hs/show-packs/${packId}/export?venue=${s1}`));
    ok(x.cpps.length === 1 && x.cpps[0].cpp.venueName === "ZZ SP Venue 1" && x.venues.length === 1 && x.ras.length === 2 && x.ras[0].ra.phase === "get_in" && x.pack.status === "signed", "one venue's pack: the RAs by phase, the method statement and that venue's plan");
    x = await json(await m(`/api/hs/show-packs/${packId}/export?venue=all`));
    ok(x.cpps.length === 2 && x.readers.length === 3, "the whole pack has every plan and the read list");
    ok((await f(`/api/hs/show-packs/${packId}/export`)).status === 403, "the export is for the show's staff");
    ok((await send(m, `/api/hs/show-packs/${packId}/send`, "POST", { tourStopId: s1, to: "nope", message: "Hi", pdf: "x" })).status === 400 && (await send(m, `/api/hs/show-packs/${packId}/send`, "POST", { tourStopId: s1, to: "venue@example.test", message: "Hi", pdf: "bm90IGEgcGRm" })).status === 400, "sending needs a real address and the pack's PDF");
    ok((await send(m, `/api/hs/show-packs/${packId}/venues`, "POST", { tourStopId: s1, action: "sent_by_hand" })).status === 200, "the production manager records sending it by hand");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.venues[0].sent === "sent" && d.venues[0].sentTo === null && d.venues[1].sent === "not_sent", "venue 1 shows Sent");

    // A change after it's signed: read and sent again
    ok((await send(m, `/api/hs/show-packs/${packId}/files?fileId=${cf.id}`, "DELETE")).status === 200, "a consultant file is removed");
    d = await json(await m(`/api/productions/${pid}/hs-pack`));
    ok(d.pack.status === "draft" && d.counts.read === 0 && d.venues[0].sent === "resend", "the sign-off comes off, everyone reads it again and venue 1 needs it again");

    ok((await send(m, `/api/hs/show-packs/${packId}`, "DELETE")).status === 403, "only admins and the H&S leads remove a pack");
    ok((await send(m, "/api/hs/show-packs/library", "POST", { title: "ZZ SP Lib" })).status === 403, "only admins and the H&S leads add to the library");
    r = await send(a, "/api/hs/show-packs/library", "POST", { title: "ZZ SP Fly floor", phases: "Get-in, tech", toWrite: true });
    const nl = await json(r);
    ok(r.status === 201 && /^LIB \d{2}\.01$/.test(nl.ref), "an admin adds a library RA to write");
    ok((await send(a, `/api/hs/show-packs/${packId}`, "DELETE")).status === 200 && !(await db.hsRiskAssessment.findUnique({ where: { id: own.id } })), "removing the pack removes its RAs");
  } finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    for (const v of made.venues) await db.venue.delete({ where: { id: v.id } }).catch(() => {});
    await db.hsRiskAssessment.deleteMany({ where: { OR: [{ ref: "LIB 98.01" }, { title: { startsWith: "ZZ SP" } }] } }).catch(() => {});
    await db.notification.deleteMany({ where: { title: { contains: "ZZ SP" } } }).catch(() => {});
    if (made.crew) await db.crew.delete({ where: { id: made.crew.id } }).catch(() => {});
    if (made.crewUser) { await db.notification.deleteMany({ where: { userId: made.crewUser.id } }).catch(() => {}); await db.user.delete({ where: { id: made.crewUser.id } }).catch(() => {}); }
  }
});
