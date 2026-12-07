import { run } from "./lib.mjs";
import { weeklyHours, averageHours, mondayOf, optOutState, optOutEnds, wtdFlag } from "../lib/workingTimeCore.ts";
import { crewReminders } from "../lib/crewRemindCore.ts";
import { leaveFields } from "../lib/leave.ts";

// Replacing TeamTrack, stage 1d (7 Dec 2026): staff working hours against the 48-hour average with signed
// opt-outs, Sickness as a leave type, and crew expiry reminders (60, 30 and 0 days). Own clock entries and
// opt-outs on the test member, removed at the end.
export default () => run("crew-hours", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const at = (iso, hm) => new Date(`${iso}T${hm}:00Z`);

  // ── Hours ───────────────────────────────────────────────────────────────
  ok(mondayOf("2026-12-07") === "2026-12-07" && mondayOf("2026-12-13") === "2026-12-07" && mondayOf("2026-12-14") === "2026-12-14", "weeks run Monday to Sunday");
  const today = new Date("2026-12-10T12:00:00Z");
  const w = weeklyHours(
    [{ startAt: at("2026-12-07", "08:00"), endAt: at("2026-12-07", "18:30") }, { startAt: at("2026-12-08", "08:00"), endAt: null }],
    [{ date: new Date("2026-12-07T00:00:00Z"), days: 1 }, { date: new Date("2026-12-09T00:00:00Z"), days: 0.5 }],
    today, 3,
  );
  ok(w.length === 3 && w[2].monday === "2026-12-07" && w[2].hours === 14.5 && w[2].estimated === true, "clocked time counts as clocked, a half day without clock times as 4 hours, and someone still clocked on isn't counted yet");
  ok(averageHours([{ hours: 50 }, { hours: 46 }]) === 48 && averageHours([]) === 0, "the average over the weeks");
  ok(wtdFlag(49, "none") === "over" && wtdFlag(45, "none") === "near" && wtdFlag(60, "opted-out") === null && wtdFlag(60, "notice") === null && wtdFlag(49, "ended") === "over", "over 48 is flagged unless they've opted out");
  const o = { signedAt: new Date("2026-01-05"), noticeAt: new Date("2026-11-30"), endsAt: optOutEnds(new Date("2026-11-30")) };
  ok(o.endsAt.toISOString().slice(0, 10) === "2027-02-28" && optOutEnds(new Date("2026-03-15")).toISOString().slice(0, 10) === "2026-06-15", "notice ends the opt-out three months later (the month's last day if shorter)");
  ok(optOutState(null) === "none" && optOutState({ ...o, noticeAt: null, endsAt: null }) === "opted-out" && optOutState(o, new Date("2027-01-01")) === "notice" && optOutState(o, new Date("2027-03-01")) === "ended", "where an opt-out stands");

  // ── Sickness ────────────────────────────────────────────────────────────
  const sick = leaveFields({ kind: "sickness", startDate: "2026-12-08", endDate: "2026-12-09" });
  ok("data" in sick && sick.data.kind === "sickness" && "error" in leaveFields({ kind: "toString", startDate: "2026-12-08" }), "Sickness is a leave type (and built-in names aren't)");

  // ── Crew expiry reminders ───────────────────────────────────────────────
  const now = new Date("2026-12-07T09:00:00Z");
  const items = [
    { crewId: 1, crewName: "A", what: "IPAF", expiresAt: new Date("2027-02-05T00:00:00Z"), ref: "q1" }, // 60
    { crewId: 1, crewName: "A", what: "First aid", expiresAt: new Date("2027-01-06T00:00:00Z"), ref: "q2" }, // 30
    { crewId: 2, crewName: "B", what: "insurance", expiresAt: new Date("2026-12-07T00:00:00Z"), ref: "pli2" }, // today
    { crewId: 2, crewName: "B", what: "passport", expiresAt: new Date("2027-06-01T00:00:00Z"), ref: "pp2" }, // far off
    { crewId: 3, crewName: "C", what: "van MOT", expiresAt: new Date("2026-12-01T00:00:00Z"), ref: "q3" }, // overdue
  ];
  let rem = crewReminders(items, now, false);
  ok(rem.length === 3 && rem[0].link.endsWith("r=60") && rem[1].link.endsWith("r=30") && rem[2].link.endsWith("r=0") && rem[2].title.includes("today"), "reminders at 60, 30 and 0 days, each stage in its link");
  ok(crewReminders(items, now, true).some(r => r.title.startsWith("C: van MOT ran out") && r.link.includes("r=late-2026-12-07")), "overdue ones get a Monday nudge");
  ok(crewReminders([{ ...items[0], expiresAt: new Date("2027-01-20T00:00:00Z") }], now, false)[0]?.link.endsWith("r=60"), "a stage missed by a skipped day is still sent (once)");

  const made = [];
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    // ── The page's data ───────────────────────────────────────────────────
    const job = await db.job.findFirst({ select: { id: true } });
    const monday = mondayOf(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date()));
    if (job) {
      const c = await db.clockEntry.create({ data: { userId: member.id, jobId: job.id, startAt: at(monday, "07:00"), endAt: at(monday, "19:00") } });
      made.push(c.id);
    }
    let d = await json(await a("/api/staff-hours"));
    const row = d.people?.find(p => p.id === member.id);
    ok(d.admin === true && !!row && row.weeks.length === 17 && (!job || row.thisWeek >= 12), "an admin sees every staff member's hours, from their clock times");
    d = await json(await m("/api/staff-hours"));
    ok(d.admin === false && d.people.length === 1 && d.people[0].id === member.id, "anyone else sees only their own");
    ok((await (await login(freelancer.email))("/api/staff-hours")).status === 403, "freelancers and clients don't see it");

    // ── Opt-outs ──────────────────────────────────────────────────────────
    ok((await m("/api/staff-hours/opt-outs", { method: "POST", body: JSON.stringify({ userId: member.id, signedAt: "2026-01-05" }) })).status === 403, "only admins record opt-outs");
    ok((await a("/api/staff-hours/opt-outs", { method: "POST", body: JSON.stringify({ userId: member.id, signedAt: "2099-01-01" }) })).status === 400, "not with a future date");
    let r = await a("/api/staff-hours/opt-outs", { method: "POST", body: JSON.stringify({ userId: member.id, signedAt: "2026-01-05", note: "Signed copy in HR folder" }) });
    ok(r.status === 201, "an admin records a signed opt-out");
    ok((await a("/api/staff-hours/opt-outs", { method: "POST", body: JSON.stringify({ userId: member.id, signedAt: "2026-02-01" }) })).status === 409, "not twice");
    d = await json(await a("/api/staff-hours"));
    const opt = d.people.find(p => p.id === member.id).optOut;
    ok(opt?.state === "opted-out" && opt.signedAt === "2026-01-05" && opt.recordedBy, "it shows, with who recorded it");
    ok((await a(`/api/staff-hours/opt-outs/${opt.id}`, { method: "PATCH", body: JSON.stringify({ noticeAt: "2025-12-01" }) })).status === 400, "notice can't be before it was signed");
    r = await a(`/api/staff-hours/opt-outs/${opt.id}`, { method: "PATCH", body: JSON.stringify({ noticeAt: "2026-11-30" }) });
    ok(r.status === 200 && (await json(r)).endsAt === "2027-02-28", "notice is recorded, ending it three months on");
    ok((await a(`/api/staff-hours/opt-outs/${opt.id}`, { method: "DELETE" })).status === 200, "one recorded by mistake can be removed");
  } finally {
    if (made.length) await db.clockEntry.deleteMany({ where: { id: { in: made } } }).catch(() => {});
    await db.workingTimeOptOut.deleteMany({ where: { userId: member.id } }).catch(() => {});
  }
});
