import crypto from "crypto";
import { run } from "./lib.mjs";

// Replacing TeamTrack, TWS stage part a (7 Dec 2026): linking a TWS staff profile to the crew
// directory ("Link a PSG freelancer"), or adding someone new as TWS-only. One record: shared tickets,
// TWS rates kept to TWS, PSG's to PSG. Own test data (example.test), removed at the end.
export default () => run("tws-link", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { entity: null, crew: [] };
  try {
    made.entity = await db.entity.create({ data: { name: `ZZ Link workshop ${tag}`, slug: `zz-link-${tag}`, hasSpace: true } });
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" } });

    // A PSG freelancer already in the directory, with a ticket and their own PSG rate
    const ann = await db.crew.create({ data: { name: `ZZ Link Ann ${tag}`, email: `link-ann-${tag}@example.test`, discipline: "Carpenter", workerType: "freelancer", worksFor: "psg", insuranceExpiry: new Date("2100-01-01") } });
    made.crew.push(ann.id);
    await db.crewQualification.create({ data: { crewId: ann.id, kind: "ipaf", title: "IPAF", expiresAt: new Date("2099-06-01") } });
    const annP = await db.staffProfile.create({ data: { entityId: made.entity.id, name: `ZZ Link Ann ${tag}`, email: `link-ann-${tag}@example.test`, primaryDiscipline: "carpentry", dayRate: 210 } });
    const benP = await db.staffProfile.create({ data: { entityId: made.entity.id, name: `ZZ Link Ben ${tag}`, email: `link-ben-${tag}@example.test`, phone: "07700 900456", primaryDiscipline: "scenic" } });
    const L = id => `/api/staff-profiles/${id}/link`;

    ok((await f(L(annP.id))).status === 403, "only PSG staff who can open the workshop");
    let d = await json(await m(L(annP.id)));
    ok(d.linked === null && d.candidates?.[0]?.id === ann.id && d.candidates[0].sameEmail && !("email" in d.candidates[0]) && !("dayRate" in d.candidates[0]), "Ann is found by her email, with no contact details or rates shown");
    d = await json(await m(`${L(annP.id)}?q=${encodeURIComponent("zz link ann")}`));
    ok(d.candidates?.some(c => c.id === ann.id), "…or by searching her name");

    let r = await send(m, L(annP.id), "POST", { crewId: ann.id });
    d = await json(r);
    ok(r.status === 200 && d.linked?.crewId === ann.id && d.linked.alsoPsg, "linked: she also works for PSG");
    ok((await db.crew.findUnique({ where: { id: ann.id } })).worksFor === "both" && (await db.staffProfile.findUnique({ where: { id: annP.id } })).crewId === ann.id, "the directory now says PSG and TWS");
    ok(d.linked.tickets.some(t => t.title === "IPAF" && t.expiresAt === "2099-06-01") && d.linked.tickets.some(t => t.title === "Public liability insurance"), "TWS sees her shared tickets and insurance");
    ok(!/rate/i.test(Object.keys(d.linked).join()) && (await db.staffProfile.findUnique({ where: { id: annP.id } })).dayRate === 210, "no PSG rates cross over; TWS rates stay on the TWS profile");
    ok((await send(m, L(benP.id), "POST", { crewId: ann.id })).status === 409, "two profiles in one workshop can't be the same person");

    // The Staff list shows the link
    const list = await json(await a(`/api/spaces/${made.entity.slug}/staff`));
    ok(list.profiles?.find(p => p.id === annP.id)?.directory === "both" && list.profiles.find(p => p.id === benP.id)?.directory === "none" && !("crew" in list.profiles[0]), "the Staff list says who's linked and who also works for PSG");

    // Ben is new to PSG
    r = await send(m, L(benP.id), "POST", { add: true });
    d = await json(r);
    const ben = await db.crew.findFirst({ where: { email: `link-ben-${tag}@example.test` } });
    if (ben) made.crew.push(ben.id);
    ok(r.status === 200 && d.linked?.crewId === ben?.id && !d.linked.alsoPsg && ben.worksFor === "tws" && ben.workerType === "freelancer" && ben.discipline === "Scenic" && ben.phone === "07700 900456", "Ben is added to the crew directory as a TWS freelancer");
    ok((await send(m, L(benP.id), "POST", { add: true })).status === 409, "not twice");

    // Unlink
    r = await send(m, L(annP.id), "DELETE");
    ok(r.status === 200 && (await db.staffProfile.findUnique({ where: { id: annP.id } })).crewId === null && (await db.crew.findUnique({ where: { id: ann.id } })).worksFor === "psg", "unlinking puts Ann back to PSG only");
    ok((await send(m, L(annP.id), "POST", {})).status === 400, "linking needs someone to link to");
  } finally {
    if (made.entity) {
      await db.staffProfile.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.userInvite.deleteMany({ where: { email: { contains: `-${tag}@example.test` } } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    }
    await db.crew.deleteMany({ where: { OR: [{ id: { in: made.crew } }, { email: { contains: `-${tag}@example.test` } }] } }).catch(() => {});
  }
});
