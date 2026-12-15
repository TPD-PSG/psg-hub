import crypto from "node:crypto";
import { run } from "./lib.mjs";
import { monthly, parseSoftware, renewalState } from "../lib/softwareCore.ts";

// Assets, stage 6 (15 Dec 2026): software and subscriptions. The plan's tools are put in once; any staff
// add and edit; costs for Finance and directors only; renewals within 30 days go to the owner (admins
// when there's none) in Waiting on you; a leaver's seats are flagged. Done when: every paid tool is
// listed with its renewal date and owner.
export default () => run("assets-software", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { leaver: null };
  const iso = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
  try {
    // The rules
    const now = new Date("2026-12-15T10:00:00Z");
    ok(renewalState("2026-12-20", now) === "soon" && renewalState("2027-03-01", now) === "ok" && renewalState("2026-12-01", now) === "passed" && renewalState(null, now) === "none", "renewal: soon within 30 days, passed, ok, none");
    ok(monthly({ cost: 120, period: "year" }) === 10 && monthly({ cost: 9.5, period: "month" }) === 9.5, "a yearly cost counts as a twelfth a month");
    let threw = ""; try { parseSoftware({ name: "X", status: "cancel_after" }, false, true); } catch (e) { threw = e.message; }
    ok(/cancelled after/.test(threw), "cancel after switch-off needs to say what switch-off");
    ok(!("cost" in parseSoftware({ name: "X", cost: "50" }, false, false)), "a cost from someone who can't see costs is ignored");

    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const post = (who, url, body = {}, method = "POST") => who(url, { method, body: JSON.stringify(body) });
    const memberRow = await db.user.findUnique({ where: { email: member.email }, select: { id: true } });
    const adminRow = await db.user.findUnique({ where: { email: admin.email }, select: { id: true } });

    let d = await (await m("/api/assets/software")).json();
    ok(["Flex", "TeamTrack", "Microsoft 365", "Shopify"].every(n => d.list.some(t => t.name === n)) && d.list.find(t => t.name === "TeamTrack")?.status === "cancel_after", "the plan's paid tools are listed, TeamTrack to cancel after its switch-off");
    ok((await f("/api/assets/software")).status === 403 && (await c("/api/assets/software")).status === 403, "freelancers and clients don't see software");

    // Member adds a tool: no cost
    let r = await post(m, "/api/assets/software", { name: `ZZ Tool ${tag}`, ownerId: memberRow.id, renewsOn: iso(10), cost: "99" });
    d = await r.json();
    let t = d.list.find(x => x.name === `ZZ Tool ${tag}`);
    ok(r.status === 201 && t.owner && t.renewal === "soon" && t.cost === null && d.seeValue === false, "staff add a tool with its owner and renewal date; they don't see or set costs");
    ok((await db.software.findUnique({ where: { id: t.id } })).cost === null, "and the cost they sent wasn't saved");
    ok((await post(m, "/api/assets/software", { name: `ZZ Bad ${tag}`, ownerId: 999999 })).status === 400, "the owner must be on the staff");
    // Admin sets the cost
    d = await (await post(a, `/api/assets/software/${t.id}`, { cost: "£1,200", period: "year" }, "PATCH")).json();
    t = d.list.find(x => x.id === t.id);
    ok(t.cost === 1200 && t.monthly === 100 && d.monthlyTotal >= 100, "an admin sees and sets the cost: £1,200 a year is £100 a month");
    ok((await post(a, `/api/assets/software/${t.id}`, { status: "cancel_after" }, "PATCH")).status === 400, "switching to cancel-after needs the switch-off named");

    // Waiting on you: the owner, then the admins for a tool with no owner
    const wait = async who => ((await (await who("/api/approvals")).json()).groups ?? []).find(g => g.key === "software")?.items ?? [];
    ok((await wait(m)).some(i => i.text.startsWith(`ZZ Tool ${tag} renews in 10 days`)), "the owner is reminded 10 days before it renews");
    ok(!(await wait(a)).some(i => i.text.includes(`ZZ Tool ${tag}`)), "not the admins when it has an owner");
    r = await post(m, "/api/assets/software", { name: `ZZ Orphan ${tag}`, renewsOn: iso(-3) });
    const orphan = (await r.json()).list.find(x => x.name === `ZZ Orphan ${tag}`);
    ok((await wait(a)).some(i => i.text === `ZZ Orphan ${tag}: put in its next renewal date`), "a tool with no owner whose date has passed goes to the admins");

    // Seats and a leaver
    made.leaver = await db.user.create({ data: { email: `zz-sw-leaver-${tag}@example.test`, name: `ZZ SW Leaver ${tag}`, role: "member", passwordHash: "x" } });
    d = await (await post(m, `/api/assets/software/${t.id}/seats`, { userId: made.leaver.id })).json();
    const seat = d.list.find(x => x.id === t.id).seats.find(s => s.userId === made.leaver.id);
    ok(!!seat && seat.leaver === false, "staff give someone a seat");
    ok((await post(m, `/api/assets/software/${t.id}/seats`, { userId: made.leaver.id })).status === 400, "not two seats for the same person");
    const ho = await (await a(`/api/users/${made.leaver.id}/handover`)).json();
    ok(ho.seats?.includes(`ZZ Tool ${tag}`), "the leaver's handover lists their software seats");
    ok((await post(a, `/api/users/${made.leaver.id}`, { deactivated: true }, "PATCH")).status === 200, "a seat doesn't stop them being deactivated");
    d = await (await m("/api/assets/software")).json();
    ok(d.list.find(x => x.id === t.id).seats.find(s => s.id === seat.id)?.leaver === true, "their seat is flagged as a leaver's");
    ok((await wait(m)).some(i => i.text === `Take ZZ SW Leaver ${tag}'s seat off ZZ Tool ${tag}`), "and the owner is asked to take it off");
    d = await (await m(`/api/assets/software/seats/${seat.id}`, { method: "DELETE" })).json();
    ok(!d.list.find(x => x.id === t.id).seats.length && !(await wait(m)).some(i => i.text.includes("ZZ SW Leaver")), "once taken off it leaves the list");

    // Deleting
    ok((await m(`/api/assets/software/${orphan.id}`, { method: "DELETE" })).status === 403, "a member can't delete a tool (cancel it instead)");
    ok((await a(`/api/assets/software/${orphan.id}`, { method: "DELETE" })).status === 200, "an admin can delete one added by mistake");
    void adminRow;
  } finally {
    await db.software.deleteMany({ where: { name: { startsWith: "ZZ " } } });
    if (made.leaver) await db.user.delete({ where: { id: made.leaver.id } }).catch(() => {});
  }
});
