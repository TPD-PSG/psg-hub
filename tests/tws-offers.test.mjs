import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { crewMayOpen } from "../lib/crewAppCore.ts";
import { offerWeeks, offerState, readWeekAnswers, weekLabel } from "../lib/twsOfferCore.ts";

// Replacing TeamTrack, TWS stage part c (7 Dec 2026): workshop offers in the crew app, accepted week by
// week; one login for the workshop and the crew app. Own test data (example.test), removed at the end.
export default () => run("tws-offers", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── Rules ───────────────────────────────────────────────────────────────
  const w = offerWeeks("2026-12-16", "2027-01-08");
  ok(w.map(x => `${x.monday}:${x.days.length}`).join() === "2026-12-14:3,2026-12-21:4,2026-12-28:3,2027-01-04:5", "an offer splits into weeks of workshop days, bank holidays left out");
  ok(offerWeeks("2026-12-26", "2026-12-28").length === 0, "a weekend and a bank holiday make no weeks");
  let s = offerState([{ monday: "a", days: 4, status: "accepted" }, { monday: "b", days: 3, status: "offered" }]);
  ok(s.status === "pencil" && s.waiting === 1 && !s.answered, "while weeks are waiting the booking is a pencil");
  s = offerState([{ monday: "a", days: 4, status: "accepted" }, { monday: "b", days: 3, status: "declined" }, { monday: "c", days: 5, status: "accepted" }]);
  ok(s.status === "booked" && s.days === 9 && s.unfilled.join() === "b" && s.answered, "they keep the weeks they accept; days go down to match; the rest are unfilled");
  ok(offerState([{ monday: "a", days: 4, status: "declined" }]).status === "contacted", "turning down every week takes them off");
  ok("error" in readWeekAnswers({ weeks: { x: "accept" } }, ["a"]) && "error" in readWeekAnswers({ weeks: { a: "maybe" } }, ["a"]) && "error" in readWeekAnswers({}, ["a"]), "answers must be accept or decline, for weeks on the offer");
  ok(readWeekAnswers({ weeks: { a: "accept", b: "decline" } }, ["a", "b"]).data?.b === "declined", "answers are read");
  ok(weekLabel("2026-12-07") === "w/c 7 Dec", "weeks are labelled by their Monday");
  ok(crewMayOpen("/spaces/tws/my-work") && crewMayOpen("/api/spaces/tws/my-work/parts/3") && !crewMayOpen("/spaces/tws/staff") && !crewMayOpen("/api/spaces/tws/staff"), "crew logins may open a workshop's My work (the space still checks it's theirs), nothing else there");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const email = `tws-offer-ann-${tag}@example.test`;
  const made = { entity: null, crew: [], users: [], jobs: [] };
  try {
    made.entity = await db.entity.create({ data: { name: `ZZ Offers ${tag}`, slug: `zz-off-${tag}`, hasSpace: true } });
    const slug = made.entity.slug;
    const a = await login(admin.email), m = await login(member.email);
    const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" } });

    // Ann: a TWS freelancer with a workshop login (from Staff)
    let r = await send(a, `/api/spaces/${slug}/staff`, "POST", { name: `ZZ Offer Ann ${tag}`, email, primaryDiscipline: "carpentry" });
    let d = await json(r);
    const annP = d.profile;
    const token = d.invite?.link?.split("/").pop();
    const info = await json(await anon(`/api/invites/${token}`));
    const pw = crypto.randomBytes(9).toString("hex");
    await anon(`/api/invites/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, acceptTerms: true, termsVersion: info.terms?.version }) });
    const annU = await db.user.findUnique({ where: { email } });
    if (annU) made.users.push(annU.id);
    ok(annP?.id && annU?.role === "freelancer", "Ann has a workshop login");
    await db.staffProfile.update({ where: { id: annP.id }, data: { dayRate: 200 } });
    const jar = new Map();
    const keep = res => { for (const ck of res.headers.getSetCookie()) { const [kv] = ck.split(";"); const [k, ...v] = kv.split("="); jar.set(k, v.join("=")); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE }) });
    keep(r);
    const ann = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), "Content-Type": "application/json" } });
    ok((await ann("/api/crew-app/workshop")).status === 404, "before she's linked, her login has no crew app");

    // A build: Ann on carpentry Wed 6 to Tue 19 May 2099; Ben (no email) leads carpentry
    const job = await db.job.create({ data: { number: `J-2099-O${tag}`, title: "Palace flats", jobType: "workshop", entityId: made.entity.id, stage: "build" } });
    made.jobs.push(job.id);
    const benP = await db.staffProfile.create({ data: { entityId: made.entity.id, name: `ZZ Offer Ben ${tag}`, phone: "07700 900111", primaryDiscipline: "carpentry" } });
    const bk = await db.buildStaff.create({ data: { jobId: job.id, profileId: annP.id, department: "carpentry", status: "contacted", startDate: new Date("2099-05-06"), endDate: new Date("2099-05-19") } });
    const benB = await db.buildStaff.create({ data: { jobId: job.id, profileId: benP.id, department: "carpentry", head: true, status: "booked", startDate: new Date("2099-05-04"), endDate: new Date("2099-05-29") } });
    ok((await send(m, `/api/build-staff/${benB.id}/offer`, "POST")).status === 400, "no email: booked by hand");

    r = await send(m, `/api/build-staff/${bk.id}/offer`, "POST");
    d = await json(r);
    const crew = await db.crew.findFirst({ where: { email } });
    if (crew) made.crew.push(crew.id);
    ok(r.status === 200 && d.sent?.weeks === 3 && d.sent.hasLogin, "the offer goes out in three weeks of workshop days");
    ok(crew?.worksFor === "tws" && crew.userId === annU?.id && (await db.staffProfile.findUnique({ where: { id: annP.id } })).crewId === crew.id, "she's added to the crew directory as TWS-only, and her workshop login opens the crew app");
    ok(d.bookings?.find(b => b.id === bk.id)?.status === "pencil" && d.bookings.find(b => b.id === bk.id).weeks.length === 3, "Staffing shows the booking pencilled, with its weeks");
    ok((await db.notification.count({ where: { userId: annU.id, title: { contains: "Workshop offer" } } })) === 1, "she's told");

    d = await json(await ann("/api/crew-app/workshop"));
    const j = d.jobs?.[0];
    ok(j?.company === "TWS" && j.weeks.map(w => `${w.monday}:${w.days}:${w.status}`).join() === "2099-05-04:3:offered,2099-05-11:5:offered,2099-05-18:2:offered", "in her crew app: the offer, week by week");
    ok(j?.reportTo?.name.includes("Ben") && j.reportTo.phone === "07700 900111" && j.day.hours === 8 && j.pay.dayRate === 200 && j.team.some(t => t.name.includes("Ben")), "the job page: report to the build lead, the workshop day, her TWS rate, who else is on");

    ok((await ann(`/api/crew-app/workshop/${bk.id}`, { method: "POST", body: JSON.stringify({ weeks: { "2099-06-01": "accept" } }) })).status === 400, "only weeks on the offer");
    r = await ann(`/api/crew-app/workshop/${bk.id}`, { method: "POST", body: JSON.stringify({ weeks: { "2099-05-04": "accept", "2099-05-11": "decline" } }) });
    d = await json(r);
    ok(r.status === 200 && d.answer?.status === "pencil" && d.answer.waiting === 1, "two weeks answered, one still waiting");
    ok((await ann(`/api/crew-app/workshop/${bk.id}`, { method: "POST", body: JSON.stringify({ weeks: { "2099-05-11": "accept" } }) })).status === 409, "an answered week can't be changed from the app");
    const told = await db.notification.findFirst({ where: { userId: admin.id ?? -1, title: { contains: `can't do w/c 11 May on J-2099-O${tag}` } } }) ?? await db.notification.findFirst({ where: { title: { contains: `can't do w/c 11 May on J-2099-O${tag}` } } });
    ok(!!told && told.body.includes("unfilled"), "the workshop managers hear that week is unfilled");
    r = await ann(`/api/crew-app/workshop/${bk.id}`, { method: "POST", body: JSON.stringify({ weeks: { "2099-05-18": "accept" } }) });
    let row = await db.buildStaff.findUnique({ where: { id: bk.id } });
    ok(r.status === 200 && row.status === "booked" && row.days === 5, "she keeps the weeks she took: booked for 5 days");

    d = await json(await m(`/api/spaces/${slug}/workshop-crew?from=2099-05-04&weeks=3`));
    const cells = d.rows?.find(x => x.id === annP.id)?.cells;
    ok(cells?.[0]?.[0]?.kind === "booked" && cells[1].length === 0 && cells[2]?.[0]?.kind === "booked", "Who's in shows the weeks she took, not the one she can't do");

    // The dates change: the offer follows
    r = await send(m, `/api/build-staff/${bk.id}`, "PATCH", { endDate: "2099-05-26" });
    row = await db.buildStaff.findUnique({ where: { id: bk.id }, include: { weeks: true } });
    ok(r.status === 200 && row.weeks.length === 4 && row.weeks.find(w => w.monday.toISOString().startsWith("2099-05-18")).status === "offered" && row.weeks.find(w => w.monday.toISOString().startsWith("2099-05-25")).status === "offered" && row.status === "pencil", "longer dates: new days go back to her to answer");

    // One login, the other way: My work points to the crew app
    ok((await json(await ann(`/api/spaces/${slug}/my-work`))).crewApp === true, "her workshop My work links to the crew app");

    // A PSG crew login linked to a TWS profile can open this workshop's My work
    const cu = await db.user.create({ data: { email: `tws-offer-cara-${tag}@example.test`, name: "ZZ Cara", role: "crew", passwordHash: "x-not-a-real-hash" } });
    made.users.push(cu.id);
    const cara = await db.crew.create({ data: { name: `ZZ Offer Cara ${tag}`, email: cu.email, discipline: "LX", workerType: "freelancer", worksFor: "psg", userId: cu.id } });
    made.crew.push(cara.id);
    const caraP = await db.staffProfile.create({ data: { entityId: made.entity.id, name: `ZZ Offer Cara ${tag}`, email: cu.email } });
    r = await send(m, `/api/staff-profiles/${caraP.id}/link`, "POST", { crewId: cara.id });
    ok(r.status === 200 && (await db.user.findUnique({ where: { id: cu.id } })).homeEntityId === made.entity.id, "linking a PSG crew login lets it into this workshop's My work");
  } finally {
    if (made.jobs.length) await db.job.deleteMany({ where: { id: { in: made.jobs } } }).catch(() => {});
    await db.notification.deleteMany({ where: { title: { contains: tag } } }).catch(() => {});
    if (made.entity) {
      await db.staffProfile.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.user.updateMany({ where: { homeEntityId: made.entity.id }, data: { homeEntityId: null } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    }
    await db.crew.deleteMany({ where: { OR: [{ id: { in: made.crew } }, { email: { contains: `-${tag}@example.test` } }] } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email: { contains: `-${tag}@example.test` } } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
