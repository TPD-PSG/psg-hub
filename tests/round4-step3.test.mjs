import { run } from "./lib.mjs";

// Round 4 audit, step 3 (5 Dec 2026): dates in UK time, calendar files, download names, the
// show-report waiting list and bad links on the leave pages. Nothing is emailed.
export default () => run("round4-step3", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { ukTimeOn } = await import("../lib/dateRules.ts");
  ok(ukTimeOn("2026-12-10", 17).toISOString() === "2026-12-10T17:00:00.000Z", "a bid due in winter is 5pm (17:00 UTC)");
  ok(ukTimeOn("2027-06-10", 17).toISOString() === "2027-06-10T16:00:00.000Z", "a bid due in summer is 5pm UK time (16:00 UTC), not 6pm");
  ok(ukTimeOn("2027-03-28", 17).toISOString() === "2027-03-28T16:00:00.000Z", "on the day the clocks go forward it's still 5pm");

  const { pollIcs } = await import("../lib/meetingPollsCore.ts");
  const base = { id: 9, seq: 2, title: "Production meeting · Café Müller ".repeat(4), start: "2026-12-10T10:00:00Z", lengthMins: 60, location: null, description: "Plan the get-in", url: "https://hub.example.test/meeting-polls/9", stamp: new Date("2026-12-05T00:00:00Z") };
  const ics = pollIcs(base);
  const enc = new TextEncoder();
  ok(ics.split("\r\n").every(l => enc.encode(l).length <= 75), "every calendar line is 75 bytes or under, accents included");
  ok(ics.replace(/\r\n /g, "").includes(`SUMMARY:${base.title.replace(/,/g, "\\,")}`), "folded lines join back to the full title, no letter split");
  ok(!ics.includes("ORGANIZER") && !ics.includes("ATTENDEE"), "an invite (not a cancellation) is unchanged: no organiser or attendees");
  const cancel = pollIcs({ ...base, cancel: true, organiser: { name: 'Dana "DJ" Lee', email: "dana@example.test" }, attendees: [{ name: "Sam", email: "sam@example.test" }] });
  ok(cancel.includes("METHOD:CANCEL") && cancel.includes('ORGANIZER;CN="Dana DJ Lee":mailto:dana@example.test'), "a cancellation names its organiser");
  ok(cancel.replace(/\r\n /g, "").includes('ATTENDEE;CN="Sam";ROLE=REQ-PARTICIPANT:mailto:sam@example.test'), "and the people it's for, so calendars take it out");

  const { disposition } = await import("../lib/fileHeaders.ts");
  const d = disposition("Rapport – Café Müller.pdf");
  ok(/^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''/.test(d) && d.includes("Caf%C3%A9%20M%C3%BCller.pdf"), "an accented report name downloads: a plain name plus the real one");
  ok(!disposition('a"b\r\nc.pdf').includes("\n") && disposition('a"b.pdf').includes('filename="ab.pdf"'), "quotes and line breaks can't break the header");

  // The waiting list: two runs at once keep each other's changes
  const { mergeUndecided, readUndecided } = await import("../lib/importAttention.ts");
  const KEY = "report-import:undecided";
  const saved = await db.setting.findUnique({ where: { key: KEY } });
  try {
    const t = new Date().toISOString();
    await db.setting.upsert({ where: { key: KEY }, update: { value: JSON.stringify({ old: t }) }, create: { key: KEY, value: JSON.stringify({ old: t }) } });
    // Run A read {old}; meanwhile run B added "fromB"
    await mergeUndecided(db, { old: t }, { old: t, fromB: t });
    // Run A finishes: it settled "old" and added "fromA", from what it read at the start
    await mergeUndecided(db, { old: t }, { fromA: t });
    const now = await readUndecided(db);
    ok("fromA" in now && "fromB" in now && !("old" in now), "two import runs at once keep each other's waiting emails (no second alert)");
  } finally {
    if (saved) await db.setting.update({ where: { key: KEY }, data: { value: saved.value } });
    else await db.setting.deleteMany({ where: { key: KEY } });
  }

  // Bad links on the leave pages answer clearly, not with a server error
  const [, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email);
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const before = await db.leaveRequest.count();
  ok((await send(m, "/api/leave", "POST", { startDate: "2026-12-14", endDate: "2026-12-14", userId: "abc" })).status === 400, "leave for a person that isn't a number: 400, not 500");
  ok((await send(a, `/api/leave/people/${member.id}`, "PUT", { approverId: "abc" })).status === 400, "an approver that isn't a number: 400, not 500");
  ok((await send(a, "/api/leave/abc", "PATCH", { action: "approve" })).status === 404, "a leave link that isn't a number: not found");
  ok((await db.leaveRequest.count()) === before, "nothing was made");
});
