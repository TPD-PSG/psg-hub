import { run } from "./lib.mjs";
import { breachDue, inWarranty, lossSteps, parseDisposal, parseLoss } from "../lib/assetCareCore.ts";

// Assets, stage 7 (15 Dec 2026): repairs (warranty checked), disposals (a director approves, IT kit needs a
// data-wipe certificate, Finance closes it in Sage) and lost or stolen (lock, wipe, cut access, breach
// decision, police, claim). Done when: a disposed laptop has a wipe certificate and is off the insurance list.
const PDF = "data:application/pdf;base64," + Buffer.from("%PDF-1.4\n% ZZ wipe certificate\n").toString("base64");

export default () => run("assets-care", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const made = { psg: null, settings: null };
  const iso = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
  try {
    // The rules
    const now = new Date("2026-12-15T10:00:00Z");
    ok(inWarranty("2026-12-15", now) && !inWarranty("2026-12-14", now) && !inWarranty(null, now), "in warranty up to and including its last day");
    let threw = ""; try { parseDisposal({ method: "recycle", reason: "Old" }); } catch (e) { threw = e.message; }
    ok(/recycler/.test(threw), "recycling needs who's taking it");
    threw = ""; try { parseLoss({ kind: "lost", details: "Left on a train" }, now); } catch (e) { threw = e.message; }
    ok(/personal data/.test(threw), "a loss report has to say whether personal data could have been on it");
    ok(breachDue("2026-12-15T10:00:00Z").toISOString() === "2026-12-18T10:00:00.000Z", "the breach decision is due 72 hours after it's reported");
    const steps = lossSteps({ kind: "stolen", personalData: true, lockedAt: null, accessCutAt: null, breach: null, policeRef: null, insuranceRef: null }, true);
    ok(steps.map(s => s.key).join() === "locked,access,breach,police,insurance", "a stolen laptop with data: lock and wipe, cut access, breach, police, insurance");
    ok(lossSteps({ kind: "lost", personalData: false, lockedAt: null, accessCutAt: null, breach: null, policeRef: null, insuranceRef: null }, false).map(s => s.key).join() === "insurance", "a lost drill: just the insurance step");

    made.settings = await db.icSettings.findUnique({ where: { id: 1 } });
    made.psg = await db.entity.create({ data: { name: "ZZ Care PSG", shortName: "ZZCP" } });
    await db.icSettings.upsert({ where: { id: 1 }, update: { psgEntityId: made.psg.id }, create: { id: 1, psgEntityId: made.psg.id } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const post = (who, url, body, method = "POST") => who(url, { method, body: JSON.stringify(body) });
    const mk = async body => (await (await post(m, "/api/assets", { entityId: made.psg.id, ...body })).json()).asset;
    const wait = async who => ((await (await who("/api/approvals")).json()).groups ?? []).find(g => g.key === "assetCare")?.items ?? [];

    // Repairs
    const laptop = await mk({ type: "it", name: "ZZ Care Laptop", warrantyEnd: iso(100), supplierName: "ZZ Dell", status: "in_use" });
    ok((await f(`/api/assets/${laptop.id}/care`)).status === 403 && (await c(`/api/assets/${laptop.id}/care`)).status === 403, "freelancers and clients don't see it");
    let r = await post(m, `/api/assets/${laptop.id}/care`, { repair: { fault: "Screen flickers", warrantyClaim: true } });
    let d = await r.json();
    ok(r.status === 201 && d.inWarranty && d.repairs.list[0].underWarranty && d.asset.status === "repair", "a fault is logged, the warranty is checked, it goes to In repair");
    d = await (await post(m, `/api/assets/repairs/${d.repairs.list[0].id}`, { status: "fixed", cost: "0", fixer: "ZZ Dell" }, "PATCH")).json();
    ok(d.asset.status === "in_use" && d.repairs.list[0].closedAt, "fixed puts it back in use");
    ok((await post(m, `/api/assets/${laptop.id}`, { status: "disposed" }, "PATCH")).status === 400, "it can't just be edited to Disposed");

    // Disposal: wipe certificate, director approves, off the insurance list, Finance closes in Sage
    d = await (await post(m, `/api/assets/${laptop.id}/care`, { dispose: { method: "recycle", reason: "Replaced", recycler: "ZZ Recycler" } })).json();
    const disp = d.disposals[0];
    ok(disp.status === "pending" && d.asset.status === "in_use", "staff ask to dispose of it; it waits for a director");
    ok((await wait(a)).some(i => i.text === `Approve: recycle ${laptop.number} ZZ Care Laptop` && /data-wipe/.test(i.detail)), "the directors see it in Waiting on you, waiting for its wipe certificate");
    ok((await post(m, `/api/assets/disposals/${disp.id}`, { decide: { approve: true } })).status === 400, "a member can't approve it");
    r = await post(a, `/api/assets/disposals/${disp.id}`, { decide: { approve: true } });
    ok(r.status === 400 && /data-wipe/.test((await r.json()).error), "a laptop can't be approved without its data-wipe certificate");
    d = await (await post(m, `/api/assets/disposals/${disp.id}`, { wipe: { name: "ZZ wipe.pdf", dataUrl: PDF } })).json();
    ok(d.disposals[0].wipeName === "ZZ wipe.pdf", "the data-wipe certificate is added");
    const cert = await m(`/api/assets/disposals/${disp.id}/wipe`);
    ok(cert.status === 200 && (await cert.text()).includes("ZZ wipe certificate"), "and opens");
    ok((await (await m("/api/assets/insurance")).json()).list.some(x => x.id === laptop.id), "still on the insurance list before it's approved");
    d = await (await post(a, `/api/assets/disposals/${disp.id}`, { decide: { approve: true } })).json();
    ok(d.asset.status === "disposed" && d.disposals[0].status === "approved", "a director approves: it's disposed of");
    ok(!(await (await m("/api/assets/insurance")).json()).list.some(x => x.id === laptop.id), "DONE WHEN: the disposed laptop has its wipe certificate and is off the insurance list");
    ok((await wait(a)).some(i => i.text === `Close ${laptop.number} ZZ Care Laptop in Sage`), "Finance is asked to close it in Sage");
    ok((await post(m, `/api/assets/disposals/${disp.id}`, { sageClosed: true })).status === 400, "a member without Finance can't mark it closed in Sage");
    d = await (await post(a, `/api/assets/disposals/${disp.id}`, { sageClosed: true })).json();
    ok(d.disposals[0].sageClosedAt && !(await wait(a)).some(i => i.text.includes(laptop.number)), "closed in Sage: off the list");
    ok((await post(m, `/api/assets/${laptop.id}/care`, { repair: { fault: "x" } })).status === 400, "nothing more can be logged on a disposed asset");

    // Turned down
    const drill = await mk({ type: "power_tool", name: "ZZ Care Drill" });
    d = await (await post(m, `/api/assets/${drill.id}/care`, { dispose: { method: "scrap", reason: "Old", recycler: "ZZ Scrap" } })).json();
    ok((await post(a, `/api/assets/disposals/${d.disposals[0].id}`, { decide: { approve: false } })).status === 400, "turning it down needs a reason");
    d = await (await post(a, `/api/assets/disposals/${d.disposals[0].id}`, { decide: { approve: false, note: "Still works" } })).json();
    ok(d.disposals[0].status === "rejected" && d.asset.status !== "disposed", "turned down: it stays");

    // Lost or stolen
    const phone = await mk({ type: "it", name: "ZZ Care Phone" });
    const memberRow = await db.user.findUnique({ where: { email: member.email }, select: { id: true } });
    await post(m, `/api/assets/${phone.id}/issue`, { userId: memberRow.id });
    r = await post(m, `/api/assets/${phone.id}/care`, { loss: { kind: "stolen", details: "Taken from the van", place: "ZZ Street", personalData: true } });
    d = await r.json();
    const loss = d.losses[0];
    ok(r.status === 201 && d.asset.status === "lost" && loss.breachDue && loss.steps.length === 5, "stolen phone reported: Lost or stolen, five steps, breach decision due");
    ok(!(await db.assetIssue.count({ where: { assetId: phone.id, returnedAt: null } })), "it's no longer down as with the person");
    ok(!(await (await m("/api/assets/insurance")).json()).list.some(x => x.id === phone.id), "and off the insurance list");
    ok((await wait(m)).some(i => i.text === `Stolen: ${phone.number} ZZ Care Phone` && !/breach/i.test(i.detail)), "the person who reported it sees what's still to do (not the breach decision)");
    ok((await wait(a)).some(i => i.text === `Stolen: ${phone.number} ZZ Care Phone` && /Breach decision by/.test(i.detail)), "the directors see the breach decision deadline");
    await post(m, `/api/assets/losses/${loss.id}`, { locked: true, accessCut: true, policeRef: "ZZ123" }, "PATCH");
    ok((await post(m, `/api/assets/losses/${loss.id}`, { breach: "not_reportable", breachNote: "x" }, "PATCH")).status === 400, "only a director makes the breach decision");
    ok((await post(m, `/api/assets/losses/${loss.id}`, { close: true }, "PATCH")).status === 400, "it can't be closed with steps left");
    await post(a, `/api/assets/losses/${loss.id}`, { breach: "not_reportable", breachNote: "Phone PIN-locked and wiped within the hour" }, "PATCH");
    d = await (await post(m, `/api/assets/losses/${loss.id}`, { insuranceRef: "ZZ-CLAIM-1" }, "PATCH")).json();
    ok(d.losses[0].steps.every(s => s.done), "every step done");
    d = await (await post(m, `/api/assets/losses/${loss.id}`, { close: true }, "PATCH")).json();
    ok(d.losses[0].closedAt && !(await wait(a)).some(i => i.text.includes(phone.number)), "closed, and off Waiting on you");
    const lostDrill = await mk({ type: "power_tool", name: "ZZ Care Lost Drill" });
    d = await (await post(m, `/api/assets/${lostDrill.id}/care`, { loss: { kind: "lost", details: "Left at a get-out", personalData: false } })).json();
    d = await (await post(m, `/api/assets/losses/${d.losses[0].id}`, { found: true }, "PATCH")).json();
    ok(d.asset.status === "spare" && d.losses[0].foundAt, "a lost drill that turns up goes back as a spare");
  } finally {
    if (made.psg) {
      await db.asset.deleteMany({ where: { entityId: made.psg.id } });
      await db.icSettings.update({ where: { id: 1 }, data: { psgEntityId: made.settings?.psgEntityId ?? null } }).catch(() => {});
      await db.entity.delete({ where: { id: made.psg.id } }).catch(() => {});
    }
  }
});
