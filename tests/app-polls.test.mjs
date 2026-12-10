import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 7b (10 Dec 2026): meeting polls from the phone, through the Hub's own
// /api/meeting-polls routes. Make a poll, vote (and change a vote), see the results grid, pick the time,
// reopen, cancel and delete; only the organiser can run it; someone not invited can't see it. No emails:
// the times are picked with sendInvites off, and everyone is a Hub person (no outside emails).
// Own test data (example.test), removed at the end.
export default () => run("app-polls", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const at = (days, h) => { const d = new Date(Date.now() + days * 86_400_000); d.setUTCHours(h, 0, 0, 0); return d.toISOString(); };

  const tag = crypto.randomBytes(4).toString("hex");
  const emails = ["org", "vic", "out"].map(x => `app-polls-${x}-${tag}@example.test`);
  const made = { users: [], polls: [] };
  try {
    const user = (email, name, role = "member") => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules: ["tasks"], allProductions: false }) } });
    const org = await user(emails[0], `ZZ Polls Org ${tag}`), vic = await user(emails[1], `ZZ Polls Vic ${tag}`), out = await user(emails[2], `ZZ Polls Out ${tag}`);
    made.users.push(org.id, vic.id, out.id);

    // Its own made-up address for the sign-in limit (30 per 15 minutes per address): the whole suite runs from one
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // in CI, and app-api alone uses half
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const o = await phone(emails[0], "571301"), v = await phone(emails[1], "571302"), x = await phone(emails[2], "571303");

    // ── Make one ──────────────────────────────────────────────────────────
    const list0 = await json(await o("/api/meeting-polls"));
    ok(list0.canCreate === true && Array.isArray(list0.people) && list0.people.some(p => p.id === vic.id) && Array.isArray(list0.productions), "the phone gets the list, who can be invited and the shows to pick from");
    ok((await o("/api/meeting-polls", { title: "", slots: [at(3, 10)] })).status === 400, "a poll needs a name");
    ok((await o("/api/meeting-polls", { title: `ZZ Polls ${tag}`, slots: [] })).status === 400, "…and at least one time");
    const mk = await o("/api/meeting-polls", { title: `ZZ Polls Planning ${tag}`, lengthMins: 45, whereKind: "teams", slots: [at(3, 10), at(4, 14), at(3, 10)], invitees: [{ userId: vic.id, mustAttend: true }], ifNeedBe: true });
    const made1 = await json(mk);
    made.polls.push(made1.id);
    ok(mk.status === 201 && made1.id, "made from the phone");
    const row = await db.meetingPoll.findUnique({ where: { id: made1.id }, include: { slots: true, invitees: true } });
    ok(row.ownerId === org.id && row.lengthMins === 45 && row.slots.length === 2 && row.invitees.length === 1 && row.invitees[0].mustAttend, "saved as the organiser's, 45 min, the repeated time once, Vic must come");
    ok(await db.notification.count({ where: { userId: vic.id, title: { contains: tag } } }) === 1, "Vic is told in the Hub");
    const [s1, s2] = row.slots.sort((a, b) => +a.startAt - +b.startAt);

    // ── Vote ──────────────────────────────────────────────────────────────
    const vl = await json(await v("/api/meeting-polls"));
    ok(vl.polls?.some(p => p.id === made1.id && !p.iVoted && !p.mine), "Vic sees it waiting for a vote");
    let r = await v(`/api/meeting-polls/${made1.id}/vote`, { answers: { [s1.id]: "no", [s2.id]: "maybe" } });
    let g = await json(r);
    ok(r.status === 200 && g.me.myAnswers[s2.id] === "maybe" && g.me.canRun === false && g.me.canVote === true, "Vic votes from the phone");
    r = await v(`/api/meeting-polls/${made1.id}/vote`, { answers: { [s1.id]: "yes", [s2.id]: "no" } });
    g = await json(r);
    ok(g.me.myAnswers[s1.id] === "yes" && g.me.myAnswers[s2.id] === "no" && g.votedCount === 1, "…and changes the vote (still one voter)");
    ok((await v(`/api/meeting-polls/${made1.id}/vote`, { answers: {} })).status === 400, "an empty vote is refused");
    const og = await json(await o(`/api/meeting-polls/${made1.id}`));
    ok(og.bestSlotId === s1.id && og.scores.find(z => z.slotId === s2.id)?.mustMissing === 1 && og.people.some(p => p.name === vic.name && p.answers[s1.id] === "yes"), "the organiser sees the best time, who must come can't make the other, and who said what");
    ok(og.me.canRun === true && og.invite && Array.isArray(og.invite.to) && og.poll.code, "the organiser gets the invite list and the voting link code");

    // ── Not theirs ────────────────────────────────────────────────────────
    ok((await x(`/api/meeting-polls/${made1.id}`)).status === 404, "someone not invited can't open it");
    ok((await v(`/api/meeting-polls/${made1.id}`, { action: "confirm", slotId: s1.id, sendInvites: false }, "PATCH")).status === 403, "only the organiser picks the time");
    ok((await v(`/api/meeting-polls/${made1.id}/remind`, {})).status === 403, "…or reminds");

    // ── Pick the time, reopen, cancel, delete ─────────────────────────────
    r = await o(`/api/meeting-polls/${made1.id}`, { action: "confirm", slotId: s1.id, sendInvites: false, videoLink: "https://teams.example.test/join/7b" }, "PATCH");
    g = await json(r);
    ok(r.status === 200 && g.poll.status === "confirmed" && g.poll.confirmedSlotId === s1.id && g.poll.videoLink === "https://teams.example.test/join/7b" && g.voting.open === false, "the time is picked from the phone, with the link; voting closes");
    ok((await v(`/api/meeting-polls/${made1.id}/vote`, { answers: { [s1.id]: "no" } })).status === 409, "no votes once the time is chosen");
    const meet = await json(await v("/api/staff-app/meetings"));
    ok(meet.meetings?.some(m => m.id === made1.id && m.videoLink === "https://teams.example.test/join/7b"), "it shows in Vic's Meetings with Join");
    g = await json(await o(`/api/meeting-polls/${made1.id}`, { action: "reopen", sendInvites: false }, "PATCH"));
    ok(g.poll?.status === "open" && g.poll.confirmedSlotId === null, "reopened");
    g = await json(await o(`/api/meeting-polls/${made1.id}`, { action: "cancel", sendInvites: false }, "PATCH"));
    ok(g.poll?.status === "cancelled", "cancelled");
    ok((await v(`/api/meeting-polls/${made1.id}`, undefined, "DELETE")).status === 403, "Vic can't delete it");
    r = await o(`/api/meeting-polls/${made1.id}`, undefined, "DELETE");
    ok(r.status === 200 && !(await db.meetingPoll.findUnique({ where: { id: made1.id } })), "the organiser deletes it");
  } finally {
    await db.meetingPoll.deleteMany({ where: { id: { in: made.polls } } }).catch(() => {});
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
