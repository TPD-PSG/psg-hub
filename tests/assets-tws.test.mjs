import crypto from "node:crypto";
import { run } from "./lib.mjs";

// Assets, stage 5 (15 Dec 2026): the TWS view. A workshop machine linked to its asset; TWS staff sign
// tools out of the cage to themselves (no signature) and back; a machine checks the person's induction
// and that it's usable first, for the cage and for a normal issue. Done when: TWS signs tools out by QR
// and machines check inductions first.
const SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

export default () => run("assets-tws", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { psg: null, tws: null, settings: null };
  try {
    made.settings = await db.icSettings.findUnique({ where: { id: 1 } });
    made.psg = await db.entity.create({ data: { name: `ZZ TWSv PSG ${tag}`, shortName: "ZZVP" } });
    made.tws = await db.entity.create({ data: { name: `ZZ TWSv Workshop ${tag}`, shortName: "ZZVT", slug: `zz-tws-${tag}`, hasSpace: true } });
    await db.icSettings.upsert({ where: { id: 1 }, update: { psgEntityId: made.psg.id, twsEntityId: made.tws.id }, create: { id: 1, psgEntityId: made.psg.id, twsEntityId: made.tws.id } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email);
    const post = (who, url, body = {}, method = "POST") => who(url, { method, body: JSON.stringify(body) });
    const mk = async body => (await (await post(m, "/api/assets", body)).json()).asset;
    const memberRow = await db.user.findUnique({ where: { email: member.email }, select: { id: true, name: true, email: true } });

    // A tool: sign out to me, back in the cage
    const drill = await mk({ entityId: made.tws.id, type: "power_tool", name: `ZZ Cage drill ${tag}`, status: "spare" });
    ok((await post(f, `/api/assets/${drill.id}/cage`)).status === 403, "a freelancer can't use the tool cage");
    let r = await post(m, `/api/assets/${drill.id}/cage`);
    let j = await r.json();
    ok(r.status === 201 && j.issues[0].cage === true && j.issues[0].userId === memberRow.id && j.asset.status === "in_use", "TWS staff sign a tool out of the cage to themselves");
    ok(!((await (await m("/api/approvals")).json()).groups ?? []).find(g => g.key === "assetSign")?.items.some(i => i.text.includes(drill.number)), "a cage sign-out isn't sent to them to sign for");
    let cage = await (await a("/api/assets/cage")).json();
    ok(cage.out.some(o => o.asset.id === drill.id && o.personName === (memberRow.name || memberRow.email)), "the cage list shows who has it");
    j = await (await post(a, `/api/assets/${drill.id}/cage`)).json();
    ok(/has it/.test(j.error ?? ""), "no one else can sign it out while it's out");
    ok((await post(m, `/api/assets/${drill.id}/return`, { condition: "good", notes: "Back in the tool cage" })).status === 200, "back in the cage");
    cage = await (await a("/api/assets/cage")).json();
    ok(!cage.out.some(o => o.asset.id === drill.id), "and off the out list");

    // PSG kit isn't in the TWS cage
    const psgKit = await mk({ entityId: made.psg.id, type: "power_tool", name: `ZZ PSG drill ${tag}` });
    ok((await post(m, `/api/assets/${psgKit.id}/cage`)).status === 400, "PSG kit can't be signed out of the TWS cage");

    // A machine: link it, then inductions count
    const machine = await db.machine.create({ data: { entityId: made.tws.id, name: `ZZ Bandsaw ${tag}`, needsInduction: true, refresherMonths: 12 } });
    const saw = await mk({ entityId: made.tws.id, type: "machine", name: `ZZ Bandsaw asset ${tag}`, status: "spare" });
    let panel = await (await m(`/api/assets/${saw.id}/machine`)).json();
    ok(panel.cage === true && panel.machine === null && panel.machines.some(x => x.id === machine.id), "a TWS asset offers the workshop's machines to link");
    ok((await post(m, `/api/assets/${psgKit.id}/machine`, { machineId: machine.id }, "PUT")).status === 400, "a machine can't link to another company's asset");
    panel = await (await post(m, `/api/assets/${saw.id}/machine`, { machineId: machine.id }, "PUT")).json();
    ok(panel.machine?.id === machine.id && panel.machine.mineOk === false, "linked: the asset shows the machine, and that you're not inducted");
    const checks = await db.assetCheck.findMany({ where: { assetId: saw.id } });
    ok(checks.length > 0 && checks.every(c => c.archived), "the asset's own unrecorded checks give way to the machine's");
    ok((await db.machine.findUnique({ where: { id: machine.id } })).assetTag === saw.number, "the machine carries the asset number");

    j = await (await post(m, `/api/assets/${saw.id}/cage`)).json();
    ok(/isn't inducted/.test(j.error ?? ""), "not inducted: the machine can't be signed out");
    j = await (await post(a, `/api/assets/${saw.id}/issue`, { userId: memberRow.id })).json();
    ok(/isn't inducted/.test(j.error ?? ""), "nor issued to them");
    j = await (await post(a, `/api/assets/${saw.id}/issue`, { personName: "ZZ Visitor", signature: SIG, agreed: true })).json();
    ok(/isn't inducted/.test(j.error ?? ""), "nor to a visitor by name who isn't inducted");

    await db.machineInduction.create({ data: { machineId: machine.id, userId: memberRow.id, personName: memberRow.name || memberRow.email, trainerName: "ZZ Trainer", inductedAt: new Date(), expiresAt: new Date(Date.now() + 200 * 864e5), traineeSignature: SIG, trainerSignature: SIG } });
    panel = await (await m(`/api/assets/${saw.id}/machine`)).json();
    ok(panel.machine.mineOk === true && panel.machine.inducted.some(i => i.name === (memberRow.name || memberRow.email)), "once inducted, the asset says so");
    r = await post(m, `/api/assets/${saw.id}/cage`);
    ok(r.status === 201, "an inducted person signs the machine out");
    ok((await post(m, `/api/assets/${saw.id}/return`, { condition: "good" })).status === 200, "and back");

    // Out of use: no one can take it
    await db.machine.update({ where: { id: machine.id }, data: { outOfUseAt: new Date(), outOfUseNote: "ZZ blade guard broken" } });
    j = await (await post(m, `/api/assets/${saw.id}/cage`)).json();
    ok(/can't be used: out of use: ZZ blade guard broken/.test(j.error ?? ""), "a machine out of use can't be signed out, even by someone inducted");
    panel = await (await m(`/api/assets/${saw.id}/machine`)).json();
    ok(/ZZ blade guard/.test(panel.machine.unavailable ?? ""), "the asset page says don't use it");

    // The workshop's Assets page in its space
    const page = await a(`/spaces/${made.tws.slug}/assets`);
    ok(page.status === 200 && (await page.text()).includes("Sign out to me"), "the workshop space has an Assets page, in its own look");
    panel = await (await post(m, `/api/assets/${saw.id}/machine`, { machineId: null }, "PUT")).json();
    ok(panel.machine === null, "a machine can be unlinked");
  } finally {
    const ids = [made.psg?.id, made.tws?.id].filter(Boolean);
    if (ids.length) {
      await db.asset.deleteMany({ where: { entityId: { in: ids } } });
      await db.machine.deleteMany({ where: { entityId: { in: ids } } });
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: made.settings?.psgEntityId ?? null, twsEntityId: made.settings?.twsEntityId ?? null } }).catch(() => {});
      await db.entity.deleteMany({ where: { id: { in: ids } } });
    }
  }
});
