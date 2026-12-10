import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { REVIEW_EMAILS, isReviewEmail, readReviewCode, reviewCodeOk } from "../lib/appReviewCore.ts";

// Phone apps stage 9 (9 Dec 2026): the sample logins Apple's and Google's reviewers use. A fixed code
// (APP_REVIEW_CODE) instead of an emailed one, sample data only, made and taken away by an admin in Hub
// Settings. This Mac's Hub has no APP_REVIEW_CODE, so here the review logins can't sign in at all.
export default () => run("app-review", async ({ db, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // its own address for the phone sign-in limit (30 per 15 minutes): CI runs the whole suite from one
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(isReviewEmail(" PSG-Review@app-review.invalid ") && isReviewEmail(REVIEW_EMAILS.tws) && !isReviewEmail("someone@example.test"), "only the two review addresses are review logins");
  ok(readReviewCode(" 123456 ") === "123456" && readReviewCode("12345") === null && readReviewCode("abcdef") === null && readReviewCode(undefined) === null, "the fixed code must be six figures, else the review sign-in is off");
  ok(reviewCodeOk(REVIEW_EMAILS.psg, "123456", "123456") && !reviewCodeOk(REVIEW_EMAILS.psg, "123457", "123456") && !reviewCodeOk(REVIEW_EMAILS.psg, "123456", null) && !reviewCodeOk("someone@example.test", "123456", "123456"), "the right code for a review address only, and never when it's off");

  const admin = await login("test-admin@example.test"), member = await login("test-member@example.test");
  try {
    ok((await member("/api/admin/app-review")).status === 403 && (await member("/api/admin/app-review", { method: "POST" })).status === 403, "only admins see or make the review logins");
    const before = await json(await admin("/api/admin/app-review"));
    ok(before.codeSet === false && before.emails?.psg === REVIEW_EMAILS.psg, "Hub Settings shows the code isn't set here, and the two addresses");

    const made = await json(await admin("/api/admin/app-review", { method: "POST" }));
    ok(made.made === true, "an admin makes the sample logins");
    const psg = await db.user.findUnique({ where: { email: REVIEW_EMAILS.psg }, include: { crewEntry: true } });
    const tws = await db.user.findUnique({ where: { email: REVIEW_EMAILS.tws }, include: { homeEntity: true } });
    ok(psg?.role === "crew" && psg.crewEntry?.worksFor === "psg", "PSG Hub: a crew login");
    const picks = await db.crewPlanPick.findMany({ where: { crewId: psg?.crewEntry?.id }, include: { plan: true } });
    ok(picks.length === 1 && picks[0].status === "confirmed" && picks[0].plan.name.startsWith("Sample (app review)"), "booked on a sample crew job only");
    ok(tws?.role === "freelancer" && tws.homeEntity?.slug === "app-review-workshop" && tws.homeEntity.spaceKind === "workshop", "TWS Hub: a freelancer whose only workshop is the sample one");
    const jobs = await db.job.findMany({ where: { entityId: tws?.homeEntityId ?? -1 }, include: { parts: true } });
    ok(jobs.length === 1 && jobs[0].parts.length === 3 && jobs[0].parts.every(p => p.userId === tws.id), "one sample build, with three pieces for them");
    ok(!!(await db.buildStaff.findFirst({ where: { jobId: jobs[0]?.id, head: true, profile: { email: REVIEW_EMAILS.tws } } })), "and booked on it as the carpentry lead");

    // Remaking gives fresh data, not a second copy
    await admin("/api/admin/app-review", { method: "POST" });
    ok(await db.user.count({ where: { email: { in: Object.values(REVIEW_EMAILS) } } }) === 2 && await db.entity.count({ where: { slug: "app-review-workshop" } }) === 1 && await db.crewPlan.count({ where: { name: { startsWith: "Sample (app review)" } } }) === 1, "remaking replaces the sample data, never doubles it");

    // What a signed-in reviewer can reach (a phone token made here, as this Mac has no fixed code)
    const phone = async (email, app) => {
      const u = await db.user.findUnique({ where: { email } });
      const t = "hubapp_" + crypto.randomBytes(32).toString("base64url");
      await db.appDevice.create({ data: { userId: u.id, tokenHash: crypto.createHash("sha256").update(t).digest("hex"), app } });
      return path => fetch(BASE + path, { redirect: "manual", headers: { Authorization: `Bearer ${t}` } });
    };
    const P = await phone(REVIEW_EMAILS.psg, "psg"), T = await phone(REVIEW_EMAILS.tws, "tws");
    const pMe = await json(await P("/api/app/v1/me")), tMe = await json(await T("/api/app/v1/me"));
    ok(pMe.apps?.join() === "psg" && tMe.apps?.join() === "tws", "each sample login opens its own app only");
    ok((await json(await P("/api/crew-app/shifts"))).shifts?.length === 1 && (await json(await T("/api/staff-app/tws/builds"))).live?.length === 1, "and sees its sample work there");
    const shut = await Promise.all(["/api/venues", "/api/suppliers", "/api/users", "/api/search?q=a", "/api/knowledge-docs", "/api/tasks"].map(async p => (await T(p)).status));
    ok(shut.every(x => x === 403), "the TWS sample login can't read the Hub's venues, suppliers, people or Ask, though freelancers usually can");
    await db.appDevice.deleteMany({ where: { user: { email: { in: Object.values(REVIEW_EMAILS) } } } });

    // Signing in: no code is emailed or stored; with no fixed code set, nothing gets in
    const code = await fetch(`${BASE}/api/app/v1/auth/code`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: REVIEW_EMAILS.psg, app: "psg" }) });
    ok(code.ok && await db.appSignInCode.count({ where: { email: REVIEW_EMAILS.psg } }) === 0, "asking for a code for a review login sends and stores nothing");
    const verify = await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email: REVIEW_EMAILS.psg, code: "000000", app: "psg" }) });
    ok(verify.status === 400 && await db.appDevice.count({ where: { user: { email: REVIEW_EMAILS.psg } } }) === 0, "with APP_REVIEW_CODE unset, the review login can't sign in");

    const gone = await json(await admin("/api/admin/app-review", { method: "DELETE" }));
    ok(gone.made === false && await db.user.count({ where: { email: { in: Object.values(REVIEW_EMAILS) } } }) === 0 && await db.entity.count({ where: { slug: "app-review-workshop" } }) === 0 && await db.crewPlan.count({ where: { name: { startsWith: "Sample (app review)" } } }) === 0 && await db.crew.count({ where: { name: { endsWith: "(app review)" } } }) === 0, "taking them away leaves nothing behind");

    const privacy = await fetch(`${BASE}/privacy`, { redirect: "manual" });
    ok(privacy.status === 200 && (await privacy.text()).includes("What the apps collect"), "the privacy page opens without a login");
  } finally {
    await admin("/api/admin/app-review", { method: "DELETE" }).catch(() => {});
  }
});
