import { run } from "./lib.mjs";
import { readSignup, signupEmail, confirmOpen } from "../lib/crewSignupCore.ts";
import { isWorksFor } from "../lib/crewCore.ts";

// Replacing TeamTrack, stage 1c (7 Dec 2026): the public "join our crew" link. Confirm the email, then anyone
// with the Crew area approves (added to the directory, emailed a private details link) or declines (deleted).
// No email leaves in tests (example.test addresses; the dev server can't send). Own sign-ups, removed at the end.
export default () => run("crew-signup", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const post = (path, body, ip) => anon(path, { method: "POST", headers: { "Content-Type": "application/json", ...(ip ? { "x-forwarded-for": ip } : {}) }, body: JSON.stringify(body) });

  // ── Rules ───────────────────────────────────────────────────────────────
  const good = { name: " Alex  Example ", email: "Alex@Example.test", discipline: "Rigger", skills: "Driver, driver, Follow spot", agree: true, worksFor: "both", workerType: "crew" };
  const r0 = readSignup(good);
  ok(!("error" in r0) && r0.signup.name === "Alex Example" && r0.signup.email === "alex@example.test" && r0.signup.skills.join() === "Driver,Follow spot" && r0.signup.worksFor === "both", "the form is tidied");
  ok("error" in readSignup({ ...good, agree: false }) && "error" in readSignup({ ...good, email: "nope" }) && "error" in readSignup({ ...good, discipline: "" }), "it needs the tick, a real email and what they do");
  ok("error" in readSignup({ ...good, phone: "call me" }) && !("error" in readSignup({ ...good, phone: "+44 7700 900123" })), "phone numbers are checked");
  const odd = readSignup({ ...good, workerType: "toString", worksFor: "toString" });
  ok(!("error" in odd) && odd.signup.workerType === "unsure" && odd.signup.worksFor === "psg" && !isWorksFor("constructor"), "built-in names aren't taken as choices");
  ok(signupEmail("a@b.co") === "a@b.co" && signupEmail("<a>@b.co") === null, "email check");
  ok(confirmOpen(new Date(Date.now() - 6 * 86_400_000)) && !confirmOpen(new Date(Date.now() - 8 * 86_400_000)), "a confirm link lasts a week");

  const EMAIL = "crew-signup-test@example.test";
  const IP = `10.9.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 200)}`;
  try {
    // ── The public form ───────────────────────────────────────────────────
    ok((await post("/api/crew-signup", { ...good, email: EMAIL, name: "Crew Signup Test", website: "spam.example" }, IP)).status === 201 && !(await db.crewSignup.findFirst({ where: { email: EMAIL } })), "a bot (hidden field filled in) is told thanks, and nothing is saved");
    ok((await post("/api/crew-signup", { ...good, email: EMAIL, name: "Crew Signup Test", startedAt: Date.now() }, IP)).status === 201 && !(await db.crewSignup.findFirst({ where: { email: EMAIL } })), "so is a form sent too fast");
    ok((await post("/api/crew-signup", { ...good, email: EMAIL, agree: false }, IP)).status === 400, "without the tick it's refused");
    let r = await post("/api/crew-signup", { ...good, email: EMAIL, name: "Crew Signup Test" }, IP);
    ok(r.status === 201 && (await json(r)).ok === true, "someone signs up without logging in");
    r = await post("/api/crew-signup", { ...good, email: EMAIL, name: "Crew Signup Test", discipline: "Electrician" }, IP);
    const rows = await db.crewSignup.findMany({ where: { email: EMAIL } });
    ok(rows.length === 1 && rows[0].discipline === "Electrician" && rows[0].confirmedAt === null, "signing up again updates the same entry, waiting for the email check");
    ok((await post("/api/crew-signup", { ...good, email: "crew-signup-test2@example.test", name: "Crew Signup Test 2" }, IP)).status === 201, "a third one an hour is fine");
    ok((await post("/api/crew-signup", { ...good, email: "crew-signup-test2b@example.test", name: "Crew Signup Test 2b" }, IP)).status === 429, "a fourth from the same address is turned away");
    await db.crewSignup.deleteMany({ where: { email: { in: ["crew-signup-test2@example.test", "crew-signup-test2b@example.test"] } } });

    const a = await login(admin.email);
    const m = await login(member.email);
    ok(!(await json(await a("/api/crew/signups"))).signups.some(s => s.email === EMAIL), "an unconfirmed sign-up doesn't show for approval");

    // ── Confirming the email ──────────────────────────────────────────────
    r = await anon(`/join-crew/confirm/${rows[0].token}`);
    let html = await r.text();
    ok(r.status === 200 && html.includes("confirmed"), "the confirm link works without a login");
    ok(!!(await db.crewSignup.findUnique({ where: { id: rows[0].id } })).confirmedAt, "and marks it confirmed");
    ok((await (await anon(`/join-crew/confirm/${rows[0].token}`)).text()).includes("already confirmed"), "opening it again says so");
    ok((await (await anon("/join-crew/confirm/not-a-real-token-at-all-xx")).text()).includes("isn"), "a made-up link says it isn't working");
    ok((await db.notification.count({ where: { userId: admin.id, kind: "crew_signup", title: { contains: "Crew Signup Test" } } })) >= 1, "people with the Crew area are told");
    ok((await anon("/join-crew")).status === 200, "the join page opens without a login");
    // Two forms (8 Dec 2026): crew and freelancers, each linking to the other
    html = await (await anon("/join-crew")).text();
    ok(html.includes("Join our crew") && html.includes("/join-freelancers") && !html.includes("How would you like to work"), "the crew form is just for crew, and points freelancers to theirs");
    r = await anon("/join-freelancers");
    html = await r.text();
    ok(r.status === 200 && html.includes("Join our freelancer list") && html.includes("/join-crew") && html.includes("invoice through one"), "the freelancer form opens without a login, with the company box");

    // ── Deciding ──────────────────────────────────────────────────────────
    let d = await json(await a("/api/crew/signups"));
    const mine = d.signups.find(s => s.email === EMAIL);
    ok(mine && d.canDecide === true && mine.skills.includes("Follow spot") && !("token" in mine) && !("ip" in mine), "a confirmed sign-up shows on the Crew page (no link or address details)");
    d = await json(await m("/api/crew/signups"));
    ok(d.canDecide === false && d.signups.some(s => s.email === EMAIL), "Productions without Crew can see who's waiting");
    ok((await m(`/api/crew/signups/${mine.id}`, { method: "POST", body: JSON.stringify({ action: "approve", workerType: "crew" }) })).status === 403, "but only the Crew area decides");
    ok((await a(`/api/crew/signups/${mine.id}`, { method: "POST", body: JSON.stringify({ action: "approve", workerType: "boss" }) })).status === 400, "approving needs freelancer or crew");
    r = await a(`/api/crew/signups/${mine.id}`, { method: "POST", body: JSON.stringify({ action: "approve", workerType: "crew" }) });
    d = await json(r);
    const crew = await db.crew.findUnique({ where: { id: d.crewId ?? 0 } });
    ok(r.status === 200 && crew?.workerType === "crew" && crew.isFreelance === false && crew.worksFor === "both" && crew.discipline === "Electrician" && crew.skills.includes("Follow spot"), "approving adds them to the directory as chosen");
    ok(!!crew?.detailsToken && crew.detailsUntil > new Date(Date.now() + 13 * 86_400_000), "with a private details link for 14 days");
    ok((await a(`/api/crew/signups/${mine.id}`, { method: "POST", body: JSON.stringify({ action: "approve", workerType: "crew" }) })).status === 409, "it can't be approved twice");

    // ── Their private details link ────────────────────────────────────────
    const D = `/api/crew-details/${crew.detailsToken}`;
    ok((await json(await anon(D))).firstName === "Crew", "the link greets them by first name, without a login");
    ok((await post(D, { niNumber: "nonsense" })).status === 400, "a bad NI number is refused");
    // Insurance and its certificate are needed too (8 Dec 2026), so the form goes as multipart
    const withIns = new FormData();
    withIns.append("json", JSON.stringify({ niNumber: "AB123456C", diet: "Vegan", kinName: "Sam", insurance: { provider: "Example Insurer", policyNo: "PL-1", coverType: "£5 million", expiresAt: new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10) } }));
    withIns.append("insuranceFile", new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "cert.pdf", { type: "application/pdf" }));
    ok((await anon(D, { method: "POST", body: withIns })).status === 200, "they add their details, with their insurance");
    const row = await db.crewPrivate.findUnique({ where: { crewId: crew.id } });
    ok(row?.sealed.startsWith("s1.") && !row.sealed.includes("AB123456C"), "stored encrypted");
    ok((await db.crewPrivateLog.findFirst({ where: { crewId: crew.id, action: "changed" } }))?.detail?.includes("through their link"), "and logged as added by them");
    ok((await anon(D)).status === 404 && (await post(D, { diet: "x" })).status === 404, "the link then stops working");
    d = await json(await a(`/api/crew/${crew.id}/private`));
    ok(d.details?.niNumber === "AB123456C" && d.details.diet === "Vegan", "a director sees what they added");

    // ── Declining ─────────────────────────────────────────────────────────
    await post("/api/crew-signup", { ...good, email: "crew-signup-test3@example.test", name: "Crew Signup Test 3" }, `${IP}1`);
    const s3 = await db.crewSignup.findFirst({ where: { email: "crew-signup-test3@example.test" } });
    await anon(`/join-crew/confirm/${s3.token}`);
    r = await a(`/api/crew/signups/${s3.id}`, { method: "POST", body: JSON.stringify({ action: "decline" }) });
    ok(r.status === 200 && !(await db.crewSignup.findUnique({ where: { id: s3.id } })), "declining deletes what they sent");

    // ── Old unconfirmed sign-ups ──────────────────────────────────────────
    const stale = await db.crewSignup.create({ data: { name: "Crew Signup Test Stale", email: "crew-signup-stale@example.test", discipline: "Rigger", token: `stale-token-${Date.now()}-xxxxxxxx`, createdAt: new Date(Date.now() - 9 * 86_400_000) } });
    ok((await (await anon(`/join-crew/confirm/${stale.token}`)).text()).includes("run out"), "a link over a week old has run out");
    await post("/api/crew-signup", { ...good, email: "crew-signup-test4@example.test", name: "Crew Signup Test 4" }, `${IP}2`);
    ok(!(await db.crewSignup.findUnique({ where: { id: stale.id } })), "unconfirmed sign-ups over a week old are deleted");
  } finally {
    await db.crewSignup.deleteMany({ where: { email: { startsWith: "crew-signup-" } } }).catch(() => {});
    await db.crew.deleteMany({ where: { email: { startsWith: "crew-signup-" } } }).catch(() => {});
    await db.notification.deleteMany({ where: { kind: "crew_signup", title: { contains: "Crew Signup Test" } } }).catch(() => {});
  }
});
