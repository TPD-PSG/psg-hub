import { run } from "./lib.mjs";

// Group Health & Safety, stage 2 (10 Dec 2026): the versioned group policy (draft → issued with an
// admin's signature → replaced), read and sign for staff, the public page crew read, the sign-up tick
// and booking-link button, the organisation table, site arrangements and policies under it.
const SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export default () => run("hs-policy", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const keep = {
    versions: (await db.hsPolicyVersion.findMany({ select: { id: true, status: true } })),
    roles: await db.hsRole.findMany(), arrangements: await db.hsArrangement.findMany(),
    sites: await db.hsSite.findMany(), subs: await db.hsSubPolicy.findMany(),
  };
  const made = { crew: null, signup: null, signupCrew: null, item: null };
  const send = (who, path, method, body) => who(path, { method, body: JSON.stringify(body) });
  const nameOf = async u => (await db.user.findUnique({ where: { id: u.id }, select: { name: true } }))?.name ?? "";
  try {
    const core = await import("../lib/hsPolicyCore.ts");
    const now = new Date();
    ok(core.policyState(null) === "none" && core.policyState({ reviewDue: new Date(now.getTime() + 90 * 864e5) }, now) === "in_date" && core.policyState({ reviewDue: new Date(now.getTime() + 20 * 864e5) }, now) === "review_soon" && core.policyState({ reviewDue: new Date(now.getTime() - 864e5) }, now) === "overdue", "policy state: none, in date, review soon (60 days), overdue");
    ok(core.missingToIssue({ statement: "x", generalPolicy: " ", arrangementsText: null }).length === 2, "all three sections are needed to issue");
    ok(core.reviewDate(new Date("2026-03-01")).toISOString().slice(0, 10) === "2027-03-01", "reviewed a year after issue");

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    ok((await f("/api/hs/policy")).status === 403 && (await c("/api/hs/policy")).status === 403, "freelancers and clients don't see the Hub page");
    let d = await json(await m("/api/hs/policy"));
    ok(d.me.editor === false && !d.staff && d.roles.some(r => r.title === "Overall responsibility") && d.sites.some(s => s.name === "Cockshute") && d.subPolicies.some(s => s.name === "COSHH" && s.state === "to_write"), "staff see the organisation, sites and policies under it, not the edit lists");
    ok((await send(m, "/api/hs/policy/versions", "POST", {})).status === 403 && (await send(m, "/api/hs/policy", "PUT", { roles: [] })).status === 403, "only admins and H&S leads start a version or edit the tables");

    // Draft → issue
    await db.hsPolicyVersion.deleteMany({ where: { status: "draft" } });
    const topBefore = (await db.hsPolicyVersion.findFirst({ orderBy: { number: "desc" } }))?.number ?? 0;
    let r = await send(a, "/api/hs/policy/versions", "POST", {});
    const v1 = await json(r);
    ok(r.status === 201 && v1.number === topBefore + 1, "an admin starts the next version");
    ok((await send(a, "/api/hs/policy/versions", "POST", {})).status === 409, "one draft at a time");
    ok((await send(a, `/api/hs/policy/versions/${v1.id}/issue`, "POST", { signature: SIG })).status === 400, "it can't be issued with sections empty");
    ok((await send(a, `/api/hs/policy/versions/${v1.id}`, "PATCH", { statement: "ZZ We will keep people safe.", generalPolicy: "ZZ General.", arrangementsText: "ZZ Arrangements." })).status === 200, "the draft is written");
    ok((await send(a, `/api/hs/policy/versions/${v1.id}/issue`, "POST", {})).status === 400, "issuing needs a signature");
    ok((await send(m, `/api/hs/policy/versions/${v1.id}/issue`, "POST", { signature: SIG })).status === 403, "only an admin issues it");
    ok((await send(a, `/api/hs/policy/versions/${v1.id}/issue`, "POST", { signature: SIG, signedRole: "Director" })).status === 200, "an admin signs and issues it");
    ok((await send(a, `/api/hs/policy/versions/${v1.id}`, "PATCH", { statement: "changed" })).status === 409, "an issued version can't be changed");
    d = await json(await m("/api/hs/policy"));
    ok(d.current?.id === v1.id && d.state === "in_date" && d.current.snapshot?.roles.length > 0 && d.me.readAt === null, "it's in force, with the organisation table kept, and staff haven't signed yet");
    let ov = await json(await m("/api/hs/overview"));
    ok(ov.needs.some(n => n.what === "Read and sign the H&S policy"), "overview: Needs you asks staff to read and sign");
    ok((await send(m, "/api/hs/policy/read", "POST", { versionId: v1.id })).status === 400, "signing needs the tick");
    ok((await send(m, "/api/hs/policy/read", "POST", { versionId: v1.id, confirm: true })).status === 200, "a member signs it");
    d = await json(await a("/api/hs/policy"));
    const memberName = await nameOf(member);
    const signedTotal = d.reads.staff.reduce((s, g) => s + g.signed, 0);
    ok(signedTotal >= 2 && !d.reads.staff.some(g => g.waiting.includes(memberName)), "read status shows the admin (who issued it) and the member as signed");
    ov = await json(await m("/api/hs/overview"));
    ok(!ov.needs.some(n => n.what === "Read and sign the H&S policy"), "and it leaves their Needs you");

    // Public page
    let p = await anon("/api/hs-policy");
    const pub = await json(p);
    ok(p.status === 200 && pub.number === v1.number && pub.statement.startsWith("ZZ") && !("signature" in pub) && !("id" in pub), "the public page shows the version in force, without the signature");
    ok((await anon("/hs-policy")).status === 200, "/hs-policy opens without a login");

    // Version 2 replaces it, and everyone signs again
    const v2 = await json(await send(a, "/api/hs/policy/versions", "POST", {}));
    ok((await db.hsPolicyVersion.findUnique({ where: { id: v2.id } })).statement === "ZZ We will keep people safe.", "version 2 starts as a copy of version 1");
    await send(a, `/api/hs/policy/versions/${v2.id}/issue`, "POST", { signature: SIG });
    ok((await db.hsPolicyVersion.findUnique({ where: { id: v1.id } })).status === "superseded", "issuing version 2 replaces version 1");
    ok((await send(m, "/api/hs/policy/read", "POST", { versionId: v1.id, confirm: true })).status === 409, "signing an old version is refused");
    ok((await anon(`/api/hs-policy?v=${pub.publicToken}`).then(json)).current === false, "an old version's link says it's been replaced");

    // Booking link and sign-up
    made.crew = await db.crew.create({ data: { name: "ZZ HS Crew", discipline: "Rigger" } });
    const job = await db.crewJob.create({ data: { role: "ZZ HS LX", date: new Date() } });
    const tok = `zzhspolicy${Date.now()}abcdefghij`;
    await db.crewOffer.create({ data: { jobId: job.id, crewId: made.crew.id, token: tok, status: "offered" } });
    let s = await json(await anon(`/api/crew-offer/${tok}/hs-policy`));
    ok(s.policy?.number === v2.number && s.read === false, "a booking link shows the policy to read");
    s = await json(await anon(`/api/crew-offer/${tok}/hs-policy`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ versionId: v2.id }) }));
    ok(s.read === true && (await db.hsPolicyRead.count({ where: { versionId: v2.id, crewId: made.crew.id, via: "booking" } })) === 1, "the crew member says they've read it");

    const IP = `10.8.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 200)}`;
    const form = { name: "ZZ HS Signup", email: "zz-hs-signup@example.test", discipline: "Rigger", agree: true, worksFor: "psg", workerType: "crew" };
    const post = body => anon("/api/crew-signup", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": IP }, body: JSON.stringify(body) });
    ok((await post(form)).status === 400, "with a policy in force, the sign-up form needs the H&S tick");
    ok((await post({ ...form, hsPolicy: true, hsPolicyToken: "wrong" })).status === 400, "for the version in force");
    r = await post({ ...form, hsPolicy: true, hsPolicyToken: (await anon("/api/hs-policy").then(json)).publicToken });
    made.signup = await db.crewSignup.findFirst({ where: { email: form.email } });
    ok(r.status === 201 && made.signup?.hsPolicyVersionId === v2.id, "the sign-up records the version they read");
    await db.crewSignup.update({ where: { id: made.signup.id }, data: { confirmedAt: new Date() } });
    r = await send(a, `/api/crew/signups/${made.signup.id}`, "POST", { action: "approve", workerType: "crew" });
    made.signupCrew = (await json(r)).crewId ?? null;
    ok(r.status === 200 && (await db.hsPolicyRead.count({ where: { versionId: v2.id, crewId: made.signupCrew ?? 0, via: "signup" } })) === 1, "approving them counts it as read");

    // Tables
    d = await json(await a("/api/hs/policy"));
    ok((await send(a, "/api/hs/policy", "PUT", { roles: [{ title: "ZZ Lead", userId: client.id }] })).status === 400, "a role's person must have a staff login");
    r = await send(a, "/api/hs/policy", "PUT", { roles: [{ title: "ZZ Overall", userId: admin.id, position: "Director" }, { title: "ZZ Adviser", name: "[Name]", covers: "Advice" }] });
    d = await json(r);
    ok(r.status === 200 && d.roles.length === 2 && d.roles[0].who.startsWith(await nameOf(admin)) && d.roles[1].who === "[Name]", "the organisation table is saved, with names from logins");
    const site = d.sites[0];
    r = await send(a, "/api/hs/policy", "PUT", { sites: [{ id: site.id, name: "ZZ Yard" }, { id: "new-1", key: "new-1", name: "ZZ New site" }], arrangements: [{ label: "ZZ First aiders", values: { [site.id]: "[Name]", "new-1": "[Name 2]" } }] });
    d = await json(r);
    const added = d.sites.find(x => x.name === "ZZ New site");
    ok(r.status === 200 && d.sites.length === 2 && d.arrangements[0].values[String(added?.id)] === "[Name 2]", "sites and arrangements are saved, new sites included");
    ok((await db.hsSite.count({ where: { id: { in: keep.sites.map(x => x.id).filter(x => x !== site.id) }, archived: true } })) === keep.sites.filter(x => !x.archived && x.id !== site.id).length, "a site taken off is archived, not deleted");
    made.item = await db.complianceItem.create({ data: { name: "ZZ COSHH policy", category: "policy", reviewAt: new Date(Date.now() + 200 * 864e5) } });
    d = await json(await send(a, "/api/hs/policy", "PUT", { subPolicies: [{ id: d.subPolicies[0].id, name: "ZZ COSHH", complianceItemId: made.item.id }] }));
    ok(d.subPolicies.length === 1 && d.subPolicies[0].state === "in_date", "a policy under it linked to the register shows its state");

    for (const url of ["/health-safety/policy"]) { const res = await m(url); ok(res.status === 200 && (await res.text()).includes("Read and signed"), `${url} opens for staff`); }
  } finally {
    const keepIds = keep.versions.map(v => v.id);
    await db.hsPolicyRead.deleteMany({ where: { versionId: { notIn: keepIds } } });
    await db.hsPolicyVersion.deleteMany({ where: { id: { notIn: keepIds } } });
    for (const v of keep.versions) await db.hsPolicyVersion.update({ where: { id: v.id }, data: { status: v.status } });
    await db.hsRole.deleteMany({}); for (const x of keep.roles) await db.hsRole.create({ data: x });
    await db.hsArrangement.deleteMany({}); for (const x of keep.arrangements) await db.hsArrangement.create({ data: x });
    await db.hsSite.deleteMany({ where: { id: { notIn: keep.sites.map(x => x.id) } } }); for (const x of keep.sites) await db.hsSite.update({ where: { id: x.id }, data: x });
    await db.hsSubPolicy.deleteMany({ where: { id: { notIn: keep.subs.map(x => x.id) } } }); for (const x of keep.subs) await db.hsSubPolicy.update({ where: { id: x.id }, data: x });
    if (made.item) await db.complianceItem.deleteMany({ where: { id: made.item.id } });
    await db.crewSignup.deleteMany({ where: { email: "zz-hs-signup@example.test" } });
    for (const id of [made.crew?.id, made.signupCrew]) if (id) await db.crew.deleteMany({ where: { id } });
    await db.crewJob.deleteMany({ where: { role: "ZZ HS LX" } });
    await db.notification.deleteMany({ where: { kind: "hs_policy_issued" } }).catch(() => null);
  }
});
