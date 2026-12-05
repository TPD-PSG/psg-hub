import { run } from "./lib.mjs";
import { busyDuring, busyText, daySpan, dueAutoReminder, canRemindNow, cleanTemplateInvitees } from "../lib/meetingPollsCore.ts";

// Meeting polls (Dec 2026), stage 4: busy marks on the new-poll grid, reminders to people who
// haven't voted (by hand and automatically), and templates (the shared starters and your own).
export default () => run("meeting-polls-smarter", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  const items = [{ userId: 1, name: "A", start: "2027-05-04T09:00:00Z", end: "2027-05-04T10:00:00Z", what: "x" }];
  ok(busyDuring("2027-05-04T09:30:00Z", 60, items).length === 1 && busyDuring("2027-05-04T10:00:00Z", 30, items).length === 0 && busyDuring("2027-05-04T08:30:00Z", 30, items).length === 0, "a time is busy only if it overlaps (back-to-back is fine)");
  ok(busyText([{ ...items[0], name: "Sam", what: "Away", maybe: true }]).includes("Sam"), "the busy note names who");
  let d = daySpan("2027-07-01T00:00:00Z", "2027-07-02T00:00:00Z");
  ok(d.start === "2027-06-30T23:00:00.000Z" && d.end === "2027-07-02T23:00:00.000Z", "whole days off run midnight to midnight, UK time (summer)");
  d = daySpan("2027-01-11T00:00:00Z", "2027-01-11T00:00:00Z", true, false);
  ok(d.start === "2027-01-11T12:00:00.000Z" && d.end === "2027-01-12T00:00:00.000Z", "a half day starts at midday");
  const now = new Date("2027-05-01T12:00:00Z");
  const base = { status: "open", autoRemind: true, closesAt: "2027-05-02T12:00:00Z", remindedAt: null };
  ok(dueAutoReminder(base, now), "a poll closing within 36 hours gets its automatic reminder");
  ok(!dueAutoReminder({ ...base, closesAt: "2027-05-04T12:00:00Z" }, now) && !dueAutoReminder({ ...base, closesAt: "2027-05-01T11:00:00Z" }, now), "not too early, and not once voting has closed");
  ok(!dueAutoReminder({ ...base, autoRemind: false }, now) && !dueAutoReminder({ ...base, closesAt: null }, now) && !dueAutoReminder({ ...base, status: "confirmed" }, now), "not when it's turned off, has no closing time, or a time is picked");
  ok(!dueAutoReminder({ ...base, remindedAt: "2027-05-01T02:00:00Z" }, now), "not if a reminder went in the last day");
  ok(canRemindNow(null, now) && !canRemindNow("2027-05-01T08:00:00Z", now) && canRemindNow("2027-05-01T05:00:00Z", now), "reminders by hand: at most one every 6 hours");
  const ti = cleanTemplateInvitees([{ userId: 5, name: "Hub Person", mustAttend: true }, { userId: 5, name: "dup" }, { name: "Outside", email: "bad" }, { name: "" }, { name: "Ext", email: "ext@example.test" }]);
  ok(ti.length === 3 && ti[0].mustAttend && !("email" in ti[1]) && ti[2].email === "ext@example.test", "template people are tidied: no duplicates, no blanks, only real emails");

  // ── Through the API ────────────────────────────────────────────────────────
  const [free, client, member, admin] = users;
  const hadStarters = !!(await db.setting.findUnique({ where: { key: "meetingPollStartersMade" } }));
  const prodIds = [];
  try {
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);

    // Busy times
    const show = await db.production.create({ data: { name: "MPX Busy Show", type: "tour" } });
    prodIds.push(show.id);
    await db.productionTeam.create({ data: { productionId: show.id, userId: member.id } });
    await db.leaveRequest.create({ data: { userId: admin.id, startDate: new Date("2027-05-10T00:00:00Z"), endDate: new Date("2027-05-10T00:00:00Z"), days: 1, status: "approved", note: "MPX" } });
    await db.leaveRequest.create({ data: { userId: member.id, startDate: new Date("2027-05-11T00:00:00Z"), endDate: new Date("2027-05-11T00:00:00Z"), days: 1, status: "pending", note: "MPX" } });
    await db.leaveRequest.create({ data: { userId: member.id, startDate: new Date("2027-05-12T00:00:00Z"), endDate: new Date("2027-05-12T00:00:00Z"), days: 1, status: "declined", note: "MPX" } });
    await db.staffAssignment.create({ data: { userId: admin.id, productionId: show.id, startDate: new Date("2027-05-13T00:00:00Z"), endDate: new Date("2027-05-13T00:00:00Z"), activityType: "FIT UP" } });
    await db.event.create({ data: { productionId: show.id, title: "Tech rehearsal", type: "Rehearsal", startAt: new Date("2027-05-14T13:00:00Z"), endAt: new Date("2027-05-14T17:00:00Z") } });
    let res = await m("/api/meeting-polls", { method: "POST", body: JSON.stringify({ title: "MPX Booked meeting", lengthMins: 60, slots: ["2027-05-14T09:00:00.000Z"], invitees: [{ userId: admin.id }] }) });
    const booked = await res.json();
    const bslot = await db.meetingPollSlot.findFirst({ where: { pollId: booked.id } });
    await m(`/api/meeting-polls/${booked.id}`, { method: "PATCH", body: JSON.stringify({ action: "confirm", slotId: bslot.id, sendInvites: false }) });

    const q = `/api/meeting-polls/busy?users=${member.id},${admin.id}&from=2027-05-10T00:00:00Z&to=2027-05-17T00:00:00Z`;
    let j = await (await m(q)).json();
    const B = j.busy ?? [];
    ok(B.some(b => b.userId === admin.id && b.what === "Away" && !b.maybe && b.start === "2027-05-09T23:00:00.000Z"), "approved leave shows as Away for the whole UK day");
    ok(B.some(b => b.userId === member.id && b.what === "Away" && b.maybe === true) && !B.some(b => b.start?.startsWith("2027-05-11T23")), "leave waiting for approval shows as maybe; declined leave doesn't show");
    ok(B.some(b => b.userId === admin.id && b.what === "MPX Busy Show: FIT UP"), "a staff booking on a show shows, with the show and what it is");
    ok(B.some(b => b.userId === member.id && b.what === "MPX Busy Show: Tech rehearsal") && !B.some(b => b.userId === admin.id && b.what.includes("Tech rehearsal")), "the show's schedule counts for its team only");
    ok(B.filter(b => b.what === "Meeting: MPX Booked meeting").length === 2, "a confirmed meeting from another poll counts for the organiser and the invitee");
    j = await (await m(`${q}&except=${booked.id}`)).json();
    ok(!j.busy.some(b => b.what === "Meeting: MPX Booked meeting"), "but not the poll you're working on");
    ok((await f(q)).status === 403 && (await c(q)).status === 403, "freelancers and clients can't see who's busy");
    ok((await m(`/api/meeting-polls/busy?users=${member.id}&from=2027-05-01T00:00:00Z&to=2027-07-01T00:00:00Z`)).status === 400, "up to 45 days at a time");

    // Reminders
    res = await m("/api/meeting-polls", { method: "POST", body: JSON.stringify({ title: "MPX Remind me", lengthMins: 30, slots: ["2027-06-01T09:00:00.000Z", "2027-06-02T09:00:00.000Z"], closesAt: "2027-05-30T17:00:00.000Z", autoRemind: true,
      invitees: [{ userId: admin.id }, { userId: free.id }, { name: "Linky Voter" }, { name: "Ema Outside", email: "ema@example.test" }, { name: "No Mail" }] }) });
    const rp = await res.json();
    ok((await db.meetingPoll.findUnique({ where: { id: rp.id } })).autoRemind === true, "the automatic reminder is saved with the poll");
    const rslots = await db.meetingPollSlot.findMany({ where: { pollId: rp.id }, orderBy: { startAt: "asc" } });
    await f(`/api/meeting-polls/${rp.id}/vote`, { method: "POST", body: JSON.stringify({ answers: { [rslots[0].id]: "yes" } }) });
    await anon(`/api/p/${rp.code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Linky Voter", email: "linky@example.test", voter: "MpxLinkyVoterKey_1234567", answers: { [rslots[0].id]: "no" } }) });
    ok((await f(`/api/meeting-polls/${rp.id}/remind`, { method: "POST" })).status === 403, "only the organiser can send a reminder");
    res = await m(`/api/meeting-polls/${rp.id}/remind`, { method: "POST" });
    j = await res.json();
    ok(res.status === 200 && j.reminded?.hub === 1, "the reminder goes to Hub people who haven't voted (not those who have)");
    ok((await db.notification.count({ where: { userId: admin.id, title: "Reminder: vote on a time for MPX Remind me" } })) === 1 && (await db.notification.count({ where: { userId: free.id, title: { startsWith: "Reminder: vote" } } })) === 0, "as a Hub notification");
    ok(j.reminded.noEmail.join() === "No Mail" && j.reminded.emailed === 0 && j.reminded.mailOn === false, "outside people with an email would get the link (email is off locally); anyone with no email is named; link voters count as voted");
    ok(!!(await db.meetingPoll.findUnique({ where: { id: rp.id } })).remindedAt && j.poll?.id === rp.id, "the reminder time is saved and the page refreshes");
    ok((await m(`/api/meeting-polls/${rp.id}/remind`, { method: "POST" })).status === 429, "a second reminder within 6 hours is refused");
    await db.meetingPoll.update({ where: { id: rp.id }, data: { remindedAt: new Date(Date.now() - 7 * 3_600_000) } });
    ok((await a(`/api/meeting-polls/${rp.id}/remind`, { method: "POST" })).status === 200, "after 6 hours it can go again (admins can send it too)");
    await m(`/api/meeting-polls/${rp.id}`, { method: "PATCH", body: JSON.stringify({ action: "confirm", slotId: rslots[0].id, sendInvites: false }) });
    await db.meetingPoll.update({ where: { id: rp.id }, data: { remindedAt: null } });
    ok((await m(`/api/meeting-polls/${rp.id}/remind`, { method: "POST" })).status === 409, "no reminders once the time is picked");

    // Templates
    res = await m("/api/meeting-polls/templates");
    j = await res.json();
    const shared = j.templates?.filter(t => t.shared) ?? [];
    ok(res.status === 200 && ["Production meeting", "Design meeting", "Internal team meeting"].every(n => shared.some(t => t.title === n)) && shared.every(t => t.canEdit === false) && j.admin === false, "the three starters are there for everyone; staff can use but not change them");
    await a("/api/meeting-polls/templates");
    ok((await db.meetingPollTemplate.count({ where: { ownerId: null, title: "Production meeting" } })) === 1, "the starters are made once only");
    ok((await f("/api/meeting-polls/templates")).status === 403 && (await c("/api/meeting-polls/templates")).status === 403, "templates are for PSG staff");

    res = await m("/api/meeting-polls/templates", { method: "POST", body: JSON.stringify({ title: "MPX Weekly catch-up", lengthMins: 45, whereKind: "zoom", note: "Bring updates", invitees: [{ userId: admin.id, name: "Admin", mustAttend: true }, { name: "Guest", email: "guest@example.test" }] }) });
    const mine = (await res.json()).id;
    ok(res.status === 201 && mine, "staff can save their own template");
    j = await (await m("/api/meeting-polls/templates")).json();
    const t = j.templates.find(x => x.id === mine);
    ok(t && !t.shared && t.canEdit && t.lengthMins === 45 && t.whereKind === "zoom" && t.invitees.length === 2 && t.invitees[0].mustAttend, "with its length, where, note and people");
    ok(!(await (await a("/api/meeting-polls/templates")).json()).templates.some(x => x.id === mine), "other people don't see your own templates");
    ok((await m("/api/meeting-polls/templates", { method: "POST", body: JSON.stringify({ title: "MPX Shared try", shared: true }) })).status === 403, "only admins can make one for everyone");
    ok((await m("/api/meeting-polls/templates", { method: "POST", body: JSON.stringify({ title: "  " }) })).status === 400, "a template needs a name");
    ok((await m(`/api/meeting-polls/templates/${mine}`, { method: "PATCH", body: JSON.stringify({ title: "MPX Weekly catch-up (Mon)", lengthMins: 30, whereKind: "teams" }) })).status === 200 && (await db.meetingPollTemplate.findUnique({ where: { id: mine } })).title === "MPX Weekly catch-up (Mon)", "you can change your own");
    const starter = shared.find(x => x.title === "Internal team meeting");
    ok((await m(`/api/meeting-polls/templates/${starter.id}`, { method: "PATCH", body: JSON.stringify({ title: "MPX hacked" }) })).status === 403 && (await m(`/api/meeting-polls/templates/${starter.id}`, { method: "DELETE" })).status === 403, "staff can't change or delete a shared one");
    res = await a("/api/meeting-polls/templates", { method: "POST", body: JSON.stringify({ title: "MPX Company meeting", shared: true, lengthMins: 60 }) });
    const sharedNew = (await res.json()).id;
    ok(res.status === 201 && (await m("/api/meeting-polls/templates").then(r => r.json())).templates.some(x => x.id === sharedNew && x.shared), "an admin's shared template shows for everyone");
    ok((await a(`/api/meeting-polls/templates/${sharedNew}`, { method: "PATCH", body: JSON.stringify({ title: "MPX Company meeting (all)", lengthMins: 60 }) })).status === 200, "and admins can change shared ones");
    ok((await f(`/api/meeting-polls/templates/${mine}`, { method: "DELETE" })).status === 404, "someone else can't delete yours");
    ok((await m(`/api/meeting-polls/templates/${mine}`, { method: "DELETE" })).status === 200 && !(await db.meetingPollTemplate.findUnique({ where: { id: mine } })), "you can delete your own");
  } finally {
    await db.meetingPoll.deleteMany({ where: { title: { startsWith: "MPX " } } });
    await db.meetingPollTemplate.deleteMany({ where: { title: { startsWith: "MPX " } } });
    await db.leaveRequest.deleteMany({ where: { note: "MPX" } });
    for (const pid of prodIds) await db.production.delete({ where: { id: pid } }).catch(() => {});
    if (!hadStarters) {
      await db.meetingPollTemplate.deleteMany({ where: { ownerId: null, title: { in: ["Production meeting", "Design meeting", "Internal team meeting"] } } });
      await db.setting.deleteMany({ where: { key: "meetingPollStartersMade" } });
    }
  }
});
