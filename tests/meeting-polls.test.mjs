import { run } from "./lib.mjs";
import { scoreSlots, bestSlot, cleanSlots, cleanAnswers, votingState, isExpired, ukMoment, slotText } from "../lib/meetingPollsCore.ts";

// Meeting polls (Dec 2026), stage 1: make a poll, vote in the Hub or on the no-login link, see the
// results grid and the best time, pick it. No Claude calls.
export default () => run("meeting-polls", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  const slots = [{ id: 1, startAt: "2027-01-05T10:00:00Z" }, { id: 2, startAt: "2027-01-06T10:00:00Z" }, { id: 3, startAt: "2027-01-07T10:00:00Z" }];
  const votes = [
    { slotId: 1, voterKey: "a", answer: "yes" }, { slotId: 1, voterKey: "b", answer: "yes" }, { slotId: 1, voterKey: "boss", answer: "no" },
    { slotId: 2, voterKey: "a", answer: "yes" }, { slotId: 2, voterKey: "boss", answer: "maybe" },
    { slotId: 3, voterKey: "a", answer: "yes" }, { slotId: 3, voterKey: "boss", answer: "yes" },
  ];
  let sc = scoreSlots(slots, votes, []);
  ok(sc.find(s => s.slotId === 1).rank === 1, "with no must-attend people, the most yeses wins");
  sc = scoreSlots(slots, votes, [{ voterKeys: ["boss"] }]);
  ok(sc.find(s => s.slotId === 3).rank === 1 && sc.find(s => s.slotId === 1).mustMissing === 1, "a time every must-attend person can come to comes first");
  ok(sc.find(s => s.slotId === 2).rank === 2, "then most yeses (an if-need-be still counts as able to come)");
  const tie = scoreSlots([{ id: 1, startAt: "2027-01-06T10:00:00Z" }, { id: 2, startAt: "2027-01-05T10:00:00Z" }], [{ slotId: 1, voterKey: "a", answer: "yes" }, { slotId: 2, voterKey: "a", answer: "yes" }], []);
  ok(tie.find(s => s.slotId === 2).rank === 1, "a tie goes to the earlier time");
  ok(bestSlot(scoreSlots(slots, [], [])) === null, "no votes, no best time");
  ok(cleanSlots(["2027-01-05T10:00:00Z", "nonsense", "2027-01-05T10:00:00Z", "2027-01-04T09:00:00Z"]).length === 2, "times offered are cleaned: no repeats or nonsense");
  const ans = cleanAnswers({ 1: "yes", 2: "maybe", 9: "yes", 3: "perhaps" }, [1, 2, 3], false);
  ok(ans.size === 1 && ans.get(1) === "yes", "answers only for this poll's times, and no if-need-be when it's turned off");
  ok(votingState({ status: "open", closesAt: "2020-01-01T00:00:00Z" }).open === false && votingState({ status: "open", closesAt: null, linkOn: false }, new Date(), true).open === false && votingState({ status: "open", closesAt: null }).open, "voting closes at the closing time, and the link can be turned off");
  ok(isExpired([{ startAt: "2026-08-01T10:00:00Z" }], "2026-07-01", new Date("2026-11-05")) && !isExpired([{ startAt: "2026-08-10T10:00:00Z" }], "2026-07-01", new Date("2026-11-05")), "polls go 90 days after their last time");
  ok(ukMoment("2027-07-01", "10:00").toISOString() === "2027-07-01T09:00:00.000Z" && ukMoment("2027-01-05", "10:00").toISOString() === "2027-01-05T10:00:00.000Z", "UK times allow for summer time");
  ok(slotText("2027-07-01T09:00:00Z", 90) === "Thu 1 Jul, 10:00–11:30", "times read in UK time");

  // ── Through the API ────────────────────────────────────────────────────────
  const [free, client, member, admin] = users;
  const prodIds = [];
  try {
    const show = await db.production.create({ data: { name: "MP Test Show", type: "tour" } });
    const other = await db.production.create({ data: { name: "MP Other Show", type: "tour" } });
    prodIds.push(show.id, other.id);
    await db.productionTeam.create({ data: { productionId: show.id, userId: member.id } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const t1 = "2027-03-02T10:00:00.000Z", t2 = "2027-03-03T14:00:00.000Z", t3 = "2027-03-04T16:30:00.000Z";
    const body = { title: "MP Design meeting", productionId: show.id, lengthMins: 90, whereKind: "zoom", slots: [t2, t1, t3],
      invitees: [{ userId: admin.id, mustAttend: true }, { userId: free.id }, { name: "Dana Designer", email: "dana@example.test", mustAttend: true }, { name: "  " }] };

    // Making one
    let res = await f("/api/meeting-polls", { method: "POST", body: JSON.stringify(body) });
    ok(res.status === 403, "freelancers can't make polls");
    ok((await c("/api/meeting-polls", { method: "POST", body: JSON.stringify(body) })).status === 403, "nor can clients");
    ok((await m("/api/meeting-polls", { method: "POST", body: JSON.stringify({ ...body, productionId: other.id }) })).status === 400, "staff can only tie a poll to a show they can see");
    ok((await m("/api/meeting-polls", { method: "POST", body: JSON.stringify({ ...body, slots: [] }) })).status === 400, "a poll needs at least one time");
    res = await m("/api/meeting-polls", { method: "POST", body: JSON.stringify(body) });
    const made = await res.json();
    ok(res.status === 201 && /^[A-Za-z0-9_-]{30,}$/.test(made.code), "staff make a poll and get a long random link code");
    const poll = await db.meetingPoll.findUnique({ where: { id: made.id }, include: { slots: { orderBy: { startAt: "asc" } }, invitees: true } });
    ok(poll.slots.length === 3 && poll.slots[0].startAt.toISOString() === t1 && poll.invitees.length === 3, "with its times in order and the blank invitee left out");
    const n = await db.notification.findMany({ where: { link: `/meeting-polls/${made.id}` } });
    ok(n.some(x => x.userId === admin.id) && n.some(x => x.userId === free.id) && !n.some(x => x.userId === member.id), "Hub people invited are told; the organiser isn't");
    const [s1, s2, s3] = poll.slots.map(s => s.id);

    // Who sees it in the Hub
    const lst = await (await f("/api/meeting-polls")).json();
    ok(lst.polls.some(p => p.id === made.id) && lst.canCreate === false && !("people" in lst), "an invited freelancer sees the poll in their list (and no staff pickers)");
    ok((await c(`/api/meeting-polls/${made.id}`)).status === 404, "someone not on the poll can't open it");

    // Voting in the Hub
    ok((await f(`/api/meeting-polls/${made.id}/vote`, { method: "POST", body: JSON.stringify({ answers: { [s1]: "yes", [s2]: "yes", [s3]: "no" } }) })).status === 200, "an invited Hub person votes in the Hub");
    await a(`/api/meeting-polls/${made.id}/vote`, { method: "POST", body: JSON.stringify({ answers: { [s1]: "no", [s2]: "maybe", [s3]: "yes" } }) });
    ok((await c(`/api/meeting-polls/${made.id}/vote`, { method: "POST", body: JSON.stringify({ answers: { [s1]: "yes" } }) })).status === 404, "someone not invited can't vote in the Hub");

    // The no-login link
    const voter = "VoterKeyForDana_123456";
    res = await anon(`/api/p/${made.code}?voter=${voter}`);
    let pub = await res.json();
    ok(res.status === 200 && pub.title === "MP Design meeting" && pub.production === "MP Test Show" && pub.slots.length === 3, "the link opens with no login");
    ok(!JSON.stringify(pub).includes("example.test") && !JSON.stringify(pub).includes(made.code), "it never shows anyone's email (or the code back)");
    ok((await anon("/api/p/not-a-real-code-at-all-xyz")).status === 404 && (await anon("/api/p/x")).status === 404, "a wrong code shows nothing");
    const page = await anon(`/p/${made.code}`);
    ok(page.status === 200 && !(page.headers.get("set-cookie") ?? "").includes("session-token"), "the vote page itself opens with no login and no session");
    const post = (b) => anon(`/api/p/${made.code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
    ok((await post({ voter, name: "", email: "dana@example.test", answers: { [s1]: "yes" } })).status === 400, "a link vote needs a name");
    ok((await post({ voter, name: "Dana", answers: { [s1]: "yes" } })).status === 400 && (await post({ voter, name: "Dana", email: "not an email", answers: { [s1]: "yes" } })).status === 400, "and an email address");
    ok((await post({ voter: "short", name: "Dana", email: "dana@example.test", answers: { [s1]: "yes" } })).status === 400, "and a proper browser key");
    res = await post({ voter, name: "dana designer", email: "Dana@Example.test", answers: { [s1]: "no", [s2]: "no", [s3]: "yes" } });
    pub = await res.json();
    ok(res.status === 200 && pub.mine?.answers[s3] === "yes", "someone outside the Hub votes on the link");
    res = await post({ voter, name: "dana designer", email: "Dana@Example.test", answers: { [s1]: "no", [s2]: "yes", [s3]: "yes" } });
    ok((await db.meetingPollVote.count({ where: { pollId: made.id, voterKey: `k:${voter}` } })) === 3, "voting again changes their answers rather than adding more");
    pub = await (await anon(`/api/p/${made.code}?voter=${voter}`)).json();
    ok(pub.mine.name === "dana designer" && pub.others.length === 2, "coming back shows their own answers, and others' (the organiser allows it)");
    ok(pub.mine.email === "dana@example.test" && !JSON.stringify(pub.others).includes("@"), "…and their own email, never anyone else's");

    // Results
    let r = await (await m(`/api/meeting-polls/${made.id}`)).json();
    const dana = r.people.find(p => p.name === "Dana Designer");
    ok(dana && dana.must && dana.voted && dana.answers[s2] === "yes", "the link vote is matched to the invited outside person by their email, with their must-attend badge");
    ok(dana.email === "dana@example.test", "the organiser sees the email they typed");
    // Round 4: someone else using the link (a forwarded link) only gets the invite if the organiser ticks them
    const stranger = "StrangerKeyForPoll_98765";
    await post({ voter: stranger, name: "Dana Designer", email: "stranger@example.test", answers: { [s2]: "yes" } });
    r = await (await m(`/api/meeting-polls/${made.id}`)).json();
    const st = r.people.find(p => p.key === `k:${stranger}`);
    ok(st && st.invite === false && !r.people.find(p => p.name === "Dana Designer" && p.key === `k:${stranger}`)?.must, "typing an invited person's name with another email doesn't count as them, and they're not sent the invite yet");
    ok(r.invite && !r.invite.to.includes("Dana Designer (stranger)") && r.invite.to.filter(n => n === "Dana Designer").length === 1, "…so the invite list only has the real Dana");
    let t = await (await m(`/api/meeting-polls/${made.id}`, { method: "PATCH", body: JSON.stringify({ linkInvite: { key: `k:${stranger}`, on: true } }) })).json();
    ok(t.people.find(p => p.key === `k:${stranger}`)?.invite === true && t.invite.to.filter(n => n === "Dana Designer").length === 2, "ticking them adds them to the invite");
    t = await (await m(`/api/meeting-polls/${made.id}`, { method: "PATCH", body: JSON.stringify({ linkInvite: { key: `k:${stranger}`, on: false } }) })).json();
    ok(t.invite.to.filter(n => n === "Dana Designer").length === 1, "…and unticking takes them off");
    ok((await f(`/api/meeting-polls/${made.id}`, { method: "PATCH", body: JSON.stringify({ linkInvite: { key: `k:${stranger}`, on: true } }) })).status >= 403, "only the organiser can tick");
    await db.meetingPollVote.deleteMany({ where: { pollId: made.id, voterKey: `k:${stranger}` } });
    r = await (await m(`/api/meeting-polls/${made.id}`)).json();
    ok(r.people[0].must && r.people.find(p => p.userId === admin.id)?.must, "must-attend people are listed first");
    ok(r.bestSlotId === s2 && r.scores.find(s => s.slotId === s1).mustMissing === 2, "the best time is one both must-attend people can come to, then the most yeses and if-need-bes");
    ok(r.scores.find(s => s.slotId === s2).yes === 2 && r.scores.find(s => s.slotId === s2).maybe === 1, "each time's totals count yes and if need be");
    ok(r.me.canRun && r.poll.code === made.code, "the organiser gets the link to copy");
    const fr = await (await f(`/api/meeting-polls/${made.id}`)).json();
    ok(!fr.me.canRun && fr.people.length === r.people.length, "an invitee sees the grid but can't run the poll");
    ok(!fr.people.some(p => p.email), "…and no one's email");
    ok((await f(`/api/meeting-polls/${made.id}`, { method: "PATCH", body: JSON.stringify({ action: "confirm", slotId: s3 }) })).status === 403, "only the organiser (or an admin) picks the time");

    // Turning the link off, picking the time
    await m(`/api/meeting-polls/${made.id}`, { method: "PATCH", body: JSON.stringify({ linkOn: false }) });
    ok((await anon(`/api/p/${made.code}`)).status === 404 && (await post({ voter, name: "Dana", email: "dana@example.test", answers: { [s1]: "yes" } })).status === 409, "a link turned off can't be opened or voted on");
    await m(`/api/meeting-polls/${made.id}`, { method: "PATCH", body: JSON.stringify({ linkOn: true }) });
    res = await m(`/api/meeting-polls/${made.id}`, { method: "PATCH", body: JSON.stringify({ action: "confirm", slotId: s3 }) });
    r = await res.json();
    ok(res.status === 200 && r.poll.status === "confirmed" && r.poll.confirmedSlotId === s3, "the organiser picks the time");
    ok((await post({ voter, name: "Dana", email: "dana@example.test", answers: { [s1]: "yes" } })).status === 409 && (await f(`/api/meeting-polls/${made.id}/vote`, { method: "POST", body: JSON.stringify({ answers: { [s1]: "yes" } }) })).status === 409, "then voting closes, on the link and in the Hub");
    pub = await (await anon(`/api/p/${made.code}`)).json();
    ok(pub.confirmedSlotId === s3, "the link shows the chosen time");
    ok((await db.notification.count({ where: { userId: free.id, title: { startsWith: "Time chosen" } } })) === 1, "Hub people invited are told the time");
    ok((await m(`/api/meeting-polls/${made.id}`, { method: "PATCH", body: JSON.stringify({ action: "confirm", slotId: 999999 }) })).status === 400, "a time from another poll can't be picked");

    // Hidden votes
    res = await m("/api/meeting-polls", { method: "POST", body: JSON.stringify({ title: "MP Private", slots: [t1], showVotes: false, ifNeedBe: false }) });
    const priv = await res.json();
    await anon(`/api/p/${priv.code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voter: "AnotherVoterKey_0001", name: "Sam", email: "sam@example.test", answers: { [(await db.meetingPollSlot.findFirst({ where: { pollId: priv.id } })).id]: "yes" } }) });
    pub = await (await anon(`/api/p/${priv.code}`)).json();
    ok(pub.others.length === 0 && pub.slots[0].yes === undefined, "when the organiser hides answers, voters don't see each other's");
    const ps = (await db.meetingPollSlot.findFirst({ where: { pollId: priv.id } })).id;
    ok((await anon(`/api/p/${priv.code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voter: "AnotherVoterKey_0002", name: "Jo", email: "jo@example.test", answers: { [ps]: "maybe" } }) })).status === 400, "if need be is refused when it's turned off");

    // Deleting
    ok((await f(`/api/meeting-polls/${made.id}`, { method: "DELETE" })).status === 403, "only the organiser deletes a poll");
    ok((await m(`/api/meeting-polls/${made.id}`, { method: "DELETE" })).status === 200 && (await db.meetingPollVote.count({ where: { pollId: made.id } })) === 0, "deleting a poll takes its votes with it");
    ok((await anon(`/api/p/${made.code}`)).status === 404, "and its link stops working");
  } finally {
    await db.meetingPoll.deleteMany({ where: { title: { startsWith: "MP " } } });
    for (const id of prodIds) await db.production.delete({ where: { id } }).catch(() => {});
  }
});
