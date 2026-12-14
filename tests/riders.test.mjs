import { run } from "./lib.mjs";
import { templateRider, copyRider, parseRider, fromRow, toRow, nextVersion, callsByPhase, isSubHeading, RiderInputError, cleanContactPicks, resolveContacts, fillHaulage } from "../lib/riderCore.ts";

// Production riders (14 Dec 2026). Stage 1: PSG's standard template, copying another show's rider, the
// rules for saving, and who can see and change it. Stage 2: the contact list, haulage and tour needs
// filled in from the Hub. Uses its own ZZ test shows, removed at the end.
export default () => run("riders", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const throws = fn => { try { fn(); return false; } catch (e) { return e instanceof RiderInputError; } };

  // ── The template and the rules ──
  const t = templateRider();
  const keys = t.sections.map(s => s.key);
  ok(["agreement", "company", "running", "crew", "preset", "power", "control", "sfx", "haulage", "scenic", "lighting", "sound", "video", "wardrobe", "other", "contacts"].every(k => keys.includes(k)),
    "the template has PSG's sections");
  ok(keys.indexOf("agreement") === 0 && keys.indexOf("crew") < keys.indexOf("power") && keys.indexOf("other") < keys.indexOf("contacts"), "in PSG's order: agreement first, contacts last");
  ok(/TMA\/BECTU/.test(t.sections.find(s => s.key === "other").body) && /QUOTATION/.test(t.sections.find(s => s.key === "other").body), "the standard TMA/BECTU and quotation lines are filled in");
  ok(t.sections.find(s => s.key === "needs").hidden && !t.sections.find(s => s.key === "lighting").hidden, "the tour-needs section starts off the rider; the rest are on");
  ok(t.crewCalls.some(c => c.phase === "show") && t.crewCalls.some(c => c.phase === "load_out") && t.notesPage, "crew calls start with load in, show call and load out; notes page on");
  ok(callsByPhase(t.crewCalls).map(g => g.label).join() === "Load in,Show call,Load out", "crew calls print grouped load in, show call, load out");

  const p = parseRider({ ...t, title: "  ", company: [{ count: "12", role: " Performers " }, { count: 1, role: "" }], crewCalls: [{ phase: "nope", lines: [{ dept: "Stage", count: 6 }, { dept: "Flys", count: 0 }, { dept: "", count: 2 }] }] });
  ok(p.title === "TECHNICAL RIDER" && p.company.length === 1 && p.company[0].count === 12 && p.company[0].role === "Performers", "blank title is TECHNICAL RIDER; blank roles dropped; numbers read");
  ok(p.crewCalls[0].phase === "other" && p.crewCalls[0].lines.length === 1, "an unknown call is 'other'; departments with no number or name are dropped");
  ok(throws(() => parseRider({ sections: [{ kind: "text", title: "" }] })), "every section needs a heading");
  ok(throws(() => parseRider({ company: [{ count: 1.5, role: "x" }] })) && throws(() => parseRider({ company: [{ count: -1, role: "x" }] })), "numbers are whole and never negative");
  ok(throws(() => parseRider({ sections: "x" })) && throws(() => parseRider({ sections: Array(61).fill({ title: "a" }) })), "junk or too many sections refused");
  const dup = parseRider({ sections: [{ id: "a", title: "One" }, { id: "a", title: "Two" }] });
  ok(dup.sections[0].id !== dup.sections[1].id && dup.sections[0].kind === "text", "two sections never share an id");
  const back = fromRow({ ...toRow(t), sections: "not json" });
  ok(back.sections.length === 0 && back.company.length === t.company.length, "a damaged saved list comes back empty, not as an error");
  const cp = copyRider(t);
  ok(cp.sections[0].id === t.sections[0].id && cp.company[0].id !== t.company[0].id && cp.sections[0].body === t.sections[0].body, "a copy keeps the wording and section ids, with fresh table rows");
  ok(nextVersion({ version: 2, sentAt: "2026-12-01", changedAt: "2026-12-02" }) === 3 && nextVersion({ version: 2, sentAt: "2026-12-02", changedAt: "2026-12-01" }) === 2 && nextVersion({ version: 1, sentAt: null, changedAt: null }) === 1,
    "it goes out as the next version only when changed after sending");
  ok(isSubHeading("TRIGGER WARNINGS") && isSubHeading("Ball Drop:") && !isSubHeading("*PLEASE NOTE, WE ENDEAVOUR") && !isSubHeading("The show travels in 2 x 13.6M Trailers."), "capital lines and 'Heading:' print as sub-headings");

  // ── Stage 2: filled in from the Hub ──
  const picks = cleanContactPicks([{ key: "contact:5", role: " CSM " }, { key: "contact:5" }, { key: "user:2" }, { key: "crew:1" }, { key: "contact:x" }]);
  ok(picks.length === 2 && picks[0].role === "CSM" && picks[1].key === "user:2", "contact picks: contacts and PSG team only, each once");
  const opts = [
    { key: "user:2", group: "PSG team", name: "ZZ PM", role: null, company: "Production Solutions Group", email: "zz-pm@example.test", phone: null },
    { key: "contact:5", group: "Contacts", name: "ZZ CSM", role: "Company Stage Manager", company: null, email: null, phone: "07000" },
  ];
  const res = resolveContacts([...picks, { key: "contact:99", role: "" }], opts);
  ok(res.length === 2 && res[0].name === "ZZ CSM" && res[0].printRole === "CSM" && res[1].printRole === "Production Management", "the list prints in the picked order, with the role typed or theirs; someone gone is left out");
  const hb = templateRider().sections.find(x => x.key === "haulage").body;
  const filled = fillHaulage(hb, [{ haulageCompany: "ZZ Haulage", vehicleInfo: "2 x 13.6m trailers" }, { haulageCompany: "ZZ Haulage", vehicleInfo: null }]);
  ok(/^The show is being moved by: ZZ Haulage$/m.test(filled) && /^The show travels in: 2 x 13.6m trailers$/m.test(filled) && /dead's trailer/.test(filled), "haulage fills the haulier and trucks, keeping the rest");
  ok(fillHaulage("Our own words", [{ haulageCompany: "ZZ Vans", vehicleInfo: null }]).startsWith("The show is being moved by: ZZ Vans\nOur own words") && fillHaulage("x", []) === "x", "with no such line it's added at the top; no haulage changes nothing");

  // ── The API ──
  const show = await db.production.create({ data: { name: "ZZ Rider Test Show", type: "tour", isTour: true } });
  const other = await db.production.create({ data: { name: "ZZ Rider Other Show", type: "play" } });
  await db.productionTeam.create({ data: { productionId: show.id, userId: freelancer.id } });
  try {
    const a = await login(admin.email), f = await login(freelancer.email), c = await login(client.email), m = await login(member.email);
    const url = `/api/productions/${show.id}/rider`;
    let r = await a(url);
    let j = await json(r);
    ok(r.status === 200 && j.rider === null && j.canEdit === true, "a show with no rider: none yet, staff can start one");
    ok((await c(url)).status === 403 && (await m(url)).status === 403, "people not on the show can't see it");
    r = await f(url, { method: "POST", body: JSON.stringify({ from: "template" }) });
    ok(r.status === 403, "a freelancer on the show can't start one");

    r = await a(url, { method: "POST", body: JSON.stringify({ from: "template" }) });
    j = await json(r);
    ok(r.status === 201 && j.rider.sections.length === t.sections.length && j.rider.version === 1, "staff start one from the template");
    ok((await a(url, { method: "POST", body: JSON.stringify({ from: "template" }) })).status === 409, "a show has one rider");
    r = await f(url);
    const fj = await json(r);
    ok(r.status === 200 && fj.rider && fj.canEdit === false, "a freelancer on the show can read it but not edit");
    ok((await f(url, { method: "PUT", body: JSON.stringify(fj.rider) })).status === 403, "and can't save it");

    const rider = j.rider;
    rider.tourLabel = "UK TOUR 2099";
    rider.power = [{ dept: "Lighting", supply: "200A power lock" }];
    rider.sections = rider.sections.filter(s => s.key !== "video");
    r = await a(url, { method: "PUT", body: JSON.stringify(rider) });
    j = await json(r);
    ok(r.ok && j.rider.tourLabel === "UK TOUR 2099" && j.rider.power[0].supply === "200A power lock" && !j.rider.sections.some(s => s.key === "video"), "staff save changes, including removing a section");
    r = await a(url, { method: "PUT", body: JSON.stringify({ ...rider, updatedAt: "2000-01-01T00:00:00.000Z" }) });
    ok(r.status === 409, "a save on top of someone else's newer changes is refused");
    r = await a(url, { method: "PUT", body: JSON.stringify({ ...j.rider, company: [{ count: "x", role: "Cast" }] }) });
    ok(r.status === 400 && /whole number/.test((await json(r)).error), "a bad number is refused in plain words");

    // Stage 2: contact list, haulage and tour needs come with the rider
    const contact = await db.productionContact.create({ data: { productionId: show.id, name: "ZZ Rider Contact", role: "CSM", email: "zz-rider-contact@example.test" } });
    const otherContact = await db.productionContact.create({ data: { productionId: other.id, name: "ZZ Not This Show" } });
    await db.haulageMovement.create({ data: { productionId: show.id, haulageCompany: "ZZ Rider Haulage", vehicleInfo: "1 x 7.5t", fromLocation: "A", toLocation: "B", departureAt: new Date() } });
    await db.productionFitNeeds.create({ data: { productionId: show.id, prosWidthMm: 9000 } });
    j = await json(await a(url));
    ok(j.rider.contactOptions.some(o => o.key === `contact:${contact.id}`) && !j.rider.contactOptions.some(o => o.key === `contact:${otherContact.id}`), "staff can pick from this show's contacts only");
    ok(j.rider.haulage[0].haulageCompany === "ZZ Rider Haulage" && j.rider.needs.prosWidthMm === 9000, "the show's haulage and tour needs come with it");
    r = await a(url, { method: "PUT", body: JSON.stringify({ ...j.rider, contactPicks: [{ key: `contact:${contact.id}`, role: "" }, { key: `contact:${otherContact.id}`, role: "" }] }) });
    j = await json(r);
    ok(r.ok && j.rider.contacts.length === 1 && j.rider.contacts[0].name === "ZZ Rider Contact" && j.rider.contacts[0].printRole === "CSM", "saving the contact list keeps only this show's people");
    const fv = await json(await f(url));
    ok(fv.rider.contacts.length === 1 && fv.rider.contactOptions === undefined && fv.rider.haulage === undefined, "viewers see the list on the rider, not everyone who could be on it");

    // Sent, then changed: it'll go out as the next version
    await db.productionRider.update({ where: { productionId: show.id }, data: { sentAt: new Date(Date.now() - 60_000) } });
    j = await json(await a(url));
    await a(url, { method: "PUT", body: JSON.stringify(j.rider) });
    j = await json(await a(url));
    ok(j.rider.version === 1 && j.rider.nextVersion === 2, "changed after sending: goes out as V2");

    // Copying
    const list = await json(await a(`/api/productions/${other.id}/rider?copyList=1`));
    ok(Array.isArray(list) && list.some(x => x.productionId === show.id && x.name === "ZZ Rider Test Show"), "other shows' riders are offered to copy");
    ok((await f(`/api/productions/${show.id}/rider?copyList=1`)).status === 403, "only staff get the copy list");
    r = await a(`/api/productions/${other.id}/rider`, { method: "POST", body: JSON.stringify({ from: show.id }) });
    j = await json(r);
    ok(r.status === 201 && j.rider.tourLabel === "UK TOUR 2099" && j.rider.version === 1 && j.rider.sentAt === null && !j.rider.sections.some(s => s.key === "video"), "a copy has the other show's rider, as a fresh V1 not yet sent");
    ok((await a(`/api/productions/${show.id}/rider`, { method: "POST", body: JSON.stringify({ from: 999999999 }) })).status !== 201, "copying from a show with no rider fails");
  } finally {
    await db.production.deleteMany({ where: { id: { in: [show.id, other.id] } } });
  }
});
