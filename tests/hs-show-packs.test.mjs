import { run } from "./lib.mjs";
import { RISK_LIBRARY, blankCpp, copyForVenue, cppProblems, cppStatus, readCpp } from "../lib/hsCppCore.ts";
import { PHASES, canStep, highRas, msProblems, nextShowRef, packStatus, readSteps, shortRef, writeProblems } from "../lib/hsShowCore.ts";

// Group Health & Safety, stage 7 (11 Dec 2026): show RAMS. A show's H&S pack holds risk assessments by
// phase, copied from the library or show-specific; it's written by the show's team, reviewed by PSG's
// competent person, countersigned by a director (who must agree the extra actions on anything still
// High), and any change takes the sign-off off. Own test data ("ZZ SP"), removed at the end.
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

  const made = { prod: null, venues: [] };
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
  }
});
