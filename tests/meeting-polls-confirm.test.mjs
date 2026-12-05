import { run } from "./lib.mjs";
import { pollIcs, cleanLink, whereLine, ukDay, ukTime } from "../lib/meetingPollsCore.ts";

// Meeting polls (Dec 2026), stage 2: confirm a time with the meeting link, the invite and its
// calendar file emailed to everyone, the meeting in the Hub calendar; updates and cancellations.
// Email isn't set up on a local Hub, so nothing is actually sent here; the counts say who would get it.
export default () => run("meeting-polls-confirm", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  const ics = pollIcs({ id: 7, seq: 2, title: "Design meeting, Act 2; set", start: "2027-07-01T09:00:00Z", lengthMins: 90, location: "https://teams.example.test/l/meetup-join/abc", description: "Teams: link\n\nBring the model", url: "https://hub.example.test/meeting-polls/7", stamp: new Date("2027-06-01T00:00:00Z") });
  ok(ics.includes("UID:psg-meeting-poll-7@psg-hub") && ics.includes("SEQUENCE:2") && ics.includes("METHOD:PUBLISH"), "the calendar file keeps one id per poll, with a version number");
  ok(ics.includes("DTSTART:20270701T090000Z") && ics.includes("DTEND:20270701T103000Z"), "it starts and ends at the right moment (UTC), 90 minutes long");
  ok(ics.includes("SUMMARY:Design meeting\\, Act 2\\; set") && ics.includes("Bring the model") && ics.includes("\\n\\n"), "text is escaped for calendars");
  ok(ics.split("\r\n").every(l => l.length <= 75), "long lines are folded");
  const cancel = pollIcs({ id: 7, seq: 3, title: "x", start: "2027-07-01T09:00:00Z", lengthMins: 30, location: null, description: "x", url: "u", cancel: true });
  ok(cancel.includes("METHOD:CANCEL") && cancel.includes("STATUS:CANCELLED") && cancel.includes("UID:psg-meeting-poll-7@psg-hub"), "a cancellation uses the same id, so calendars drop the meeting");
  ok(cleanLink("https://zoom.us/j/123") === "https://zoom.us/j/123" && cleanLink("") === null && cleanLink("javascript:alert(1)") === false && cleanLink("not a link") === false, "a meeting link must be a web address");
  ok(whereLine({ whereKind: "zoom", whereText: null, videoLink: null }) === "Zoom (link to follow)" && whereLine({ whereKind: "in_person", whereText: "Rehearsal room 2", videoLink: null }) === "In person: Rehearsal room 2", "where reads well for each kind of meeting");
  ok(ukDay("2027-07-01T23:30:00Z") === "2027-07-02" && ukTime("2027-07-01T09:00:00Z") === "10:00", "calendar days and times are UK time");

  // ── Through the API ────────────────────────────────────────────────────────
  const [free, client, member, admin] = users;
  try {
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const t1 = "2027-03-02T10:00:00.000Z", t2 = "2027-03-03T14:00:00.000Z";
    let res = await m("/api/meeting-polls", { method: "POST", body: JSON.stringify({ title: "MPC Production meeting", lengthMins: 60, whereKind: "teams", slots: [t1, t2],
      invitees: [{ userId: admin.id }, { userId: free.id }, { name: "Dana Outside", email: "dana@example.test" }, { name: "No Email Person" }] }) });
    const { id, code } = await res.json();
    const poll = await db.meetingPoll.findUnique({ where: { id }, include: { slots: { orderBy: { startAt: "asc" } } } });
    const [s1, s2] = poll.slots.map(s => s.id);
    const patch = (who, body) => who(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify(body) });

    let r = await (await m(`/api/meeting-polls/${id}`)).json();
    ok(r.invite && r.invite.to.length === 4 && r.invite.noEmail.join() === "No Email Person", "before confirming, the organiser sees who'll get the invite and who has no email");
    ok(!JSON.stringify(r.invite).includes("@") && !JSON.stringify(r.poll.owner).includes("@"), "by name only: no email addresses are sent to the page");
    ok(!("invite" in (await (await f(`/api/meeting-polls/${id}`)).json())), "invitees don't see the invite list");

    // Confirming
    ok((await patch(m, { action: "update" })).status === 409, "there's nothing to update before a time is picked");
    ok((await patch(m, { action: "confirm", slotId: s1, videoLink: "javascript:alert(1)" })).status === 400, "a meeting link that isn't a web address is refused");
    const teams = "https://teams.microsoft.com/l/meetup-join/test-meeting";
    res = await patch(m, { action: "confirm", slotId: s1, videoLink: teams });
    r = await res.json();
    ok(res.status === 200 && r.poll.status === "confirmed" && r.poll.videoLink === teams && r.poll.confirmedAt, "the organiser confirms a time with the Teams link pasted in");
    ok(r.sent && r.sent.to === 4 && r.sent.emailed === 0 && r.sent.mailOn === false, "the invite would go to the organiser and the three people with emails (email is off locally)");
    ok((await db.meetingPoll.findUnique({ where: { id } })).inviteSeq === 1, "the calendar file starts at version 1");
    ok((await db.notification.count({ where: { userId: free.id, title: "Time chosen: MPC Production meeting" } })) === 1, "Hub people invited are told");

    // The calendar file
    res = await f(`/api/meeting-polls/${id}/ics`);
    const body = await res.text();
    ok(res.status === 200 && /text\/calendar/.test(res.headers.get("content-type")) && body.includes("DTSTART:20270302T100000Z") && body.includes("teams.microsoft.com") && body.includes("SEQUENCE:1"), "invitees can download the meeting as a calendar file, with the link");
    ok((await c(`/api/meeting-polls/${id}/ics`)).status === 404, "someone not on the poll can't");
    const anonIcs = await anon(`/api/meeting-polls/${id}/ics`);
    ok(anonIcs.status !== 200, "nor can anyone without a login");

    // The public link: the time, never the meeting link
    const pub = await (await anon(`/api/p/${code}`)).json();
    ok(pub.confirmedSlotId === s1 && !JSON.stringify(pub).includes("teams.microsoft.com"), "the voting link shows the time but not the meeting link");

    // The Hub calendar
    let cal = await (await f("/api/calendar")).json();
    let ev = Array.isArray(cal) ? cal.find(e => e.id === `meeting-poll-${id}`) : null;
    ok(ev && ev.type === "meeting" && ev.startDate === "2027-03-02" && ev.title === "10:00 MPC Production meeting" && ev.href === `/meeting-polls/${id}`, "the meeting is in the Hub calendar of the Hub people invited");
    cal = await (await m("/api/calendar")).json();
    ok(cal.some(e => e.id === `meeting-poll-${id}`), "and the organiser's");
    cal = await (await c("/api/calendar")).json();
    ok(!Array.isArray(cal) || !cal.some(e => e.id === `meeting-poll-${id}`), "but not anyone else's");

    // Updating the link, moving the time
    const zoomish = "https://teams.microsoft.com/l/meetup-join/new-link";
    r = await (await patch(m, { action: "update", videoLink: zoomish })).json();
    ok(r.poll.videoLink === zoomish && r.sent?.to === 4 && (await db.meetingPoll.findUnique({ where: { id } })).inviteSeq === 2, "changing the link re-sends the invite as version 2");
    ok((await patch(f, { action: "update" })).status === 403, "only the organiser (or an admin) can change it");
    r = await (await patch(a, { action: "confirm", slotId: s2 })).json();
    ok(r.poll.confirmedSlotId === s2 && (await db.notification.count({ where: { userId: free.id, title: "New time: MPC Production meeting" } })) === 1, "an admin can move it to another time; Hub people are told the new time");
    cal = await (await f("/api/calendar")).json();
    ev = cal.find(e => e.id === `meeting-poll-${id}`);
    ok(ev?.startDate === "2027-03-03" && ev.title.startsWith("14:00"), "the calendar follows the new time");
    ok((await patch(m, { action: "update", sendInvites: false })).status === 200, "the organiser can save without emailing");

    // Cancelling
    const before = (await db.meetingPoll.findUnique({ where: { id } })).inviteSeq;
    r = await (await patch(m, { action: "cancel" })).json();
    ok(r.poll.status === "cancelled" && r.sent?.to === 4 && (await db.meetingPoll.findUnique({ where: { id } })).inviteSeq === before + 1, "cancelling a confirmed meeting sends the cancellation, one version on");
    ok((await db.notification.count({ where: { userId: free.id, title: "Cancelled: MPC Production meeting" } })) === 1, "Hub people are told it's off");
    cal = await (await f("/api/calendar")).json();
    ok(!cal.some(e => e.id === `meeting-poll-${id}`) && (await f(`/api/meeting-polls/${id}/ics`)).status === 404, "and it leaves the Hub calendar");

    // Reopening and confirming again
    r = await (await patch(m, { action: "reopen" })).json();
    ok(r.poll.status === "open" && r.sent === null, "a cancelled poll can be reopened (no meeting was on, so no email)");
    r = await (await patch(m, { action: "confirm", slotId: s1, sendInvites: false })).json();
    ok(r.poll.status === "confirmed" && r.sent === null, "and confirmed again, this time without emailing");
  } finally {
    await db.meetingPoll.deleteMany({ where: { title: { startsWith: "MPC " } } });
  }
});
