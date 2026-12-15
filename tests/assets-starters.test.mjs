import crypto from "node:crypto";
import { run } from "./lib.mjs";
import { kitFor, kitOutText, parseRoleKits } from "../lib/assetStartersCore.ts";

// Assets, stage 4 (15 Dec 2026): starters and leavers. Kit lists per role; kit set aside for a new
// starter from Recruitment (ticked on their onboarding checklist), cleared when it's issued; a leaver
// can't be deactivated, handed over and deactivated, or deleted with company kit still out.
// Done when: a leaver can't be closed off with kit still out.
export default () => run("assets-starters", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { psg: null, settings: null, kits: undefined, company: null, leaver: null };
  try {
    // The rules
    const kits = parseRoleKits([{ role: "Production Manager", items: ["Laptop", " Phone ", ""] }, { role: "Manager", items: ["Laptop"] }, { role: "production manager", items: ["dupe"] }, { role: "", items: ["x"] }]);
    ok(kits.length === 2 && kits[0].items.join() === "Laptop,Phone", "kit lists are tidied (no blanks or repeats)");
    ok(kitFor("Senior Production Manager", kits)?.role === "Production Manager" && kitFor("Office Manager", kits)?.role === "Manager" && kitFor("Rigger", kits) === null, "a job title gets the closest role's kit");
    ok(kitOutText([]) === null && /ZZ1 Laptop/.test(kitOutText([{ asset: { number: "ZZ1", name: "Laptop" } }])), "what a leaver still has, in words");

    made.settings = await db.icSettings.findUnique({ where: { id: 1 } });
    made.kits = (await db.setting.findUnique({ where: { key: "assets.roleKits" } }))?.value ?? null;
    made.psg = await db.entity.create({ data: { name: `ZZ Starters PSG ${tag}`, shortName: "ZZSP" } });
    await db.icSettings.upsert({ where: { id: 1 }, update: { psgEntityId: made.psg.id }, create: { id: 1, psgEntityId: made.psg.id } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email);
    const post = (who, url, body, method = "POST") => who(url, { method, body: JSON.stringify(body) });
    const mk = async body => (await (await post(m, "/api/assets", { entityId: made.psg.id, ...body })).json()).asset;

    // Kit lists: any staff
    ok((await post(f, "/api/assets/starters", { kits: [] }, "PUT")).status === 403, "a freelancer can't see or change kit lists");
    let r = await post(m, "/api/assets/starters", { kits: [{ role: `ZZ Rigger ${tag}`, items: ["Laptop", "Hi-vis"] }] }, "PUT");
    let d = await r.json();
    ok(r.status === 200 && d.kits.some(k => k.role === `ZZ Rigger ${tag}`), "staff set a kit list for a role");
    ok(d.canSeeStarters === false && d.starters.length === 0, "a member who isn't a keeper doesn't see starters' names");

    // A new starter from Recruitment
    const future = new Date(Date.now() + 14 * 864e5);
    const co = await db.recCompany.create({ data: { code: `ZZ${tag}`, name: `ZZ Starters Co ${tag}`, entityId: made.psg.id, sortOrder: 99 } });
    made.company = co.id;
    const job = await db.recJob.create({ data: { companyId: co.id, slug: `zz-st-${tag}`, title: `ZZ Rigger ${tag}` } });
    const app = await db.recApplicant.create({ data: { jobId: job.id, name: `ZZ Starter Sam ${tag}`, email: `zz-starter-${tag}@example.test`, stage: "hired" } });
    const offer = await db.recOffer.create({ data: { applicantId: app.id, status: "accepted", jobTitle: `Senior ZZ Rigger ${tag}`, salary: "£1", startDate: future, probation: "3 months", letter: "ZZ", contract: "ZZ", code: crypto.randomBytes(12).toString("hex"), signedAt: new Date() } });
    await db.recOnboarding.create({ data: { applicantId: app.id, offerId: offer.id, code: crypto.randomBytes(12).toString("hex") } });

    const laptop = await mk({ type: "it", name: `ZZ Starter laptop ${tag}`, status: "spare" });
    d = await (await a("/api/assets/starters")).json();
    let st = d.starters.find(s => s.applicantId === app.id);
    ok(!!st && st.role === `ZZ Rigger ${tag}` && st.kitList.join() === "Laptop,Hi-vis", "the starter shows for an admin with their role's kit list");
    ok(d.spare.some(x => x.id === laptop.id), "spare kit is offered to set aside");
    ok((await post(m, "/api/assets/starters", { setAside: { applicantId: app.id, assetId: laptop.id } })).status === 403, "a member who isn't a keeper can't set kit aside");
    r = await post(a, "/api/assets/starters", { setAside: { applicantId: app.id, assetId: laptop.id } });
    d = await r.json();
    st = d.starters.find(s => s.applicantId === app.id);
    ok(r.status === 200 && st.setAside.some(x => x.asset.id === laptop.id) && !d.spare.some(x => x.id === laptop.id), "an admin sets the laptop aside for them");
    ok((await post(a, "/api/assets/starters", { setAside: { applicantId: app.id, assetId: laptop.id } })).status === 400, "it can't be set aside twice");
    const ob = await db.recOnboarding.findUnique({ where: { applicantId: app.id } });
    const items = JSON.parse(ob.items);
    ok(items.kit?.done === true && items.kit.note.includes(laptop.number), "Kit and PPE is ticked on their onboarding checklist, with the asset number");
    const list = await (await m(`/api/assets?company=${made.psg.id}`)).json();
    ok(list.assets.find(x => x.id === laptop.id)?.setAsides?.[0]?.personName === app.name, "the register shows it's set aside for them");

    // On the day: they're on the Hub now; issuing it clears the set-aside
    made.leaver = await db.user.create({ data: { email: `zz-leaver-${tag}@example.test`, name: `ZZ Starter Sam ${tag}`, role: "member", passwordHash: "x" } });
    await db.recOnboarding.update({ where: { applicantId: app.id }, data: { staffUserId: made.leaver.id, staffAt: new Date() } });
    r = await post(a, `/api/assets/${laptop.id}/issue`, { userId: made.leaver.id });
    ok(r.status === 201, "issued to them on the day");
    d = await (await a("/api/assets/starters")).json();
    st = d.starters.find(s => s.applicantId === app.id);
    ok(st.setAside.length === 0 && st.issued.some(x => x.id === laptop.id && !x.signedAt), "it's no longer set aside: they have it, to sign for");
    ok(d.people.some(p => p.userId === made.leaver.id && p.kit.some(k => k.id === laptop.id)), "Who has company kit lists them");

    // The leaver can't be closed off with kit out
    r = await post(a, `/api/users/${made.leaver.id}`, { deactivated: true }, "PATCH");
    let j = await r.json();
    ok(r.status === 409 && j.error.includes(laptop.number), "deactivating them is refused while they have the laptop");
    const ho = await (await a(`/api/users/${made.leaver.id}/handover`)).json();
    ok(ho.kit?.some(k => k.number === laptop.number), "the leaver's handover lists the kit to get back");
    r = await post(a, `/api/users/${made.leaver.id}/handover`, { toUserId: admin.id, kinds: [], deactivate: true });
    ok(r.status === 409, "handing over and deactivating is refused too");
    ok((await a(`/api/users/${made.leaver.id}`, { method: "DELETE" })).status === 409, "and so is deleting them");
    ok(!(await db.user.findUnique({ where: { id: made.leaver.id } })).deactivatedAt, "they're still active");

    // Back it comes: now they can go
    ok((await post(m, `/api/assets/${laptop.id}/return`, { condition: "good" })).status === 200, "the laptop is marked back");
    r = await post(a, `/api/users/${made.leaver.id}`, { deactivated: true }, "PATCH");
    ok(r.status === 200 && !!(await db.user.findUnique({ where: { id: made.leaver.id } })).deactivatedAt, "with everything back they can be deactivated");
  } finally {
    if (made.psg) {
      await db.asset.deleteMany({ where: { entityId: made.psg.id } });
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: made.settings?.psgEntityId ?? null } }).catch(() => {});
    }
    if (made.company) { await db.recJob.deleteMany({ where: { companyId: made.company } }); await db.recCompany.delete({ where: { id: made.company } }).catch(() => {}); }
    if (made.psg) await db.entity.delete({ where: { id: made.psg.id } }).catch(() => {});
    if (made.leaver) await db.user.delete({ where: { id: made.leaver.id } }).catch(() => {});
    if (made.kits === null) await db.setting.deleteMany({ where: { key: "assets.roleKits" } });
    else if (made.kits !== undefined) await db.setting.upsert({ where: { key: "assets.roleKits" }, update: { value: made.kits }, create: { key: "assets.roleKits", value: made.kits } });
  }
});
