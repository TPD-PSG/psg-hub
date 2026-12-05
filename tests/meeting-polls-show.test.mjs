import { run } from "./lib.mjs";
import { writeFile, unlink, mkdir } from "fs/promises";
import { join } from "path";

// Meeting polls (Dec 2026), stage 3: a show's polls on its Meetings tab, the show's logo on the vote
// link, and a confirmed show poll becoming a meeting in the show's Meetings and schedule.
export default () => run("meeting-polls-show", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const prodIds = [];
  const logoDir = join(process.cwd(), "public", "production-logos");
  // CI runs the built Hub (production mode), which reads logos from /data/production-logos
  const prodLogoDir = "/data/production-logos";
  let logoFile = null, prodLogoWritten = false;
  try {
    const show = await db.production.create({ data: { name: "MPS Test Show", type: "tour" } });
    const other = await db.production.create({ data: { name: "MPS Other Show", type: "tour" } });
    prodIds.push(show.id, other.id);
    await db.productionTeam.create({ data: { productionId: show.id, userId: member.id } });
    // A tiny logo for the show (removed afterwards)
    await mkdir(logoDir, { recursive: true });
    logoFile = `mps-test-${show.id}.png`;
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    await writeFile(join(logoDir, logoFile), png);
    if (process.env.CI) prodLogoWritten = await mkdir(prodLogoDir, { recursive: true }).then(() => writeFile(join(prodLogoDir, logoFile), png)).then(() => true, () => false);
    await db.production.update({ where: { id: show.id }, data: { logoUrl: `/api/production-logos/${logoFile}` } });

    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const t1 = "2027-04-06T09:00:00.000Z", t2 = "2027-04-07T13:00:00.000Z";
    // An admin makes the show's poll without inviting the member who's on the show
    let res = await a("/api/meeting-polls", { method: "POST", body: JSON.stringify({ title: "MPS Production meeting", productionId: show.id, lengthMins: 60, whereKind: "in_person", whereText: "Rehearsal room 1", slots: [t1, t2], invitees: [{ userId: free.id }, { name: "Visiting Designer" }] }) });
    const { id, code } = await res.json();
    await a("/api/meeting-polls", { method: "POST", body: JSON.stringify({ title: "MPS Other show poll", productionId: other.id, slots: [t1] }) });
    const slots = await db.meetingPollSlot.findMany({ where: { pollId: id }, orderBy: { startAt: "asc" } });

    // The show's Polls tab
    let j = await (await m(`/api/meeting-polls?productionId=${show.id}`)).json();
    ok(j.polls?.length === 1 && j.polls[0].id === id, "the show's Polls tab lists its polls for staff on the show, even ones they're not invited to");
    ok((await m(`/api/meeting-polls?productionId=${other.id}`)).status === 404, "but not a show they can't see");
    ok((await f(`/api/meeting-polls?productionId=${show.id}`)).status === 404 && (await c(`/api/meeting-polls?productionId=${show.id}`)).status === 404, "freelancers and clients don't get a show's Polls tab");
    res = await m(`/api/meeting-polls/${id}`);
    const r = await res.json();
    ok(res.status === 200 && r.me.canVote === false && r.me.canRun === false, "staff on the show can open its poll (to see it), but don't run it");
    ok((await m(`/api/meeting-polls/${id}/vote`, { method: "POST", body: JSON.stringify({ answers: { [slots[0].id]: "yes" } }) })).status === 403, "and vote on the link, not in the Hub, unless invited");
    ok((await c(`/api/meeting-polls/${id}`)).status === 404, "someone with no part in the show still can't open it");

    // The show's logo on the vote link
    const pub = await (await anon(`/api/p/${code}`)).json();
    ok(pub.showLogo === true && pub.production === "MPS Test Show" && !JSON.stringify(pub).includes("production-logos"), "the vote link knows the show has a logo, without giving away where it's kept");
    res = await anon(`/api/p/${code}/logo`);
    if (process.env.CI && !prodLogoWritten && res.status === 404) results.push("PASS  (skipped on CI: can't place a logo in the production logo folder) the show's logo is served for that poll's link");
    else ok(res.status === 200 && res.headers.get("content-type") === "image/png", "the show's logo is served for that poll's link, with no login");
    ok((await anon(`/api/production-logos/${logoFile}`)).status !== 200, "while the Hub's own logo address still needs a login");
    const other2 = await db.meetingPoll.findFirst({ where: { title: "MPS Other show poll" } });
    ok((await anon(`/api/p/${other2.code}/logo`)).status === 404, "a show with no logo has none on its link");
    await a(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ linkOn: false }) });
    ok((await anon(`/api/p/${code}/logo`)).status === 404, "and the logo goes when the link is turned off");
    await a(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ linkOn: true }) });

    // Confirming puts the meeting in the show
    res = await a(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "confirm", slotId: slots[0].id, whereText: "Rehearsal room 2" }) });
    let poll = await db.meetingPoll.findUnique({ where: { id } });
    let meeting = poll.meetingId ? await db.meeting.findUnique({ where: { id: poll.meetingId } }) : null;
    let event = poll.eventId ? await db.event.findUnique({ where: { id: poll.eventId } }) : null;
    ok(res.status === 200 && meeting && meeting.productionId === show.id && meeting.title === "MPS Production meeting" && meeting.meetingDate.toISOString() === t1 && meeting.location === "In person: Rehearsal room 2", "confirming adds the meeting to the show's Meetings, with where it is");
    ok(meeting && JSON.parse(meeting.attendees).extra.includes("Visiting Designer"), "listing who was invited");
    ok(event && event.productionId === show.id && event.type === "Meeting" && event.startAt.toISOString() === t1 && event.endAt.toISOString() === "2027-04-06T10:00:00.000Z", "and an hour-long Meeting entry to the show's schedule");
    const list = await (await m(`/api/productions/${show.id}/meetings`)).json();
    ok(Array.isArray(list) && list.some(x => x.id === poll.meetingId), "the show's team sees it in the Meetings tab");
    j = await (await a(`/api/meeting-polls/${id}`)).json();
    ok(j.poll.meetingId === poll.meetingId, "the poll page links to it");

    // Moving it moves the meeting and schedule entry (no duplicates)
    await a(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "confirm", slotId: slots[1].id, sendInvites: false }) });
    poll = await db.meetingPoll.findUnique({ where: { id } });
    ok((await db.meeting.count({ where: { productionId: show.id } })) === 1 && (await db.meeting.findUnique({ where: { id: poll.meetingId } })).meetingDate.toISOString() === t2, "moving the time moves the meeting, without making a second one");
    ok((await db.event.count({ where: { productionId: show.id } })) === 1 && (await db.event.findUnique({ where: { id: poll.eventId } })).startAt.toISOString() === t2, "and its schedule entry");

    // Cancelling: an untouched meeting goes; one with minutes stays
    await a(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "cancel", sendInvites: false }) });
    ok((await db.meeting.count({ where: { productionId: show.id } })) === 0 && (await db.event.count({ where: { productionId: show.id } })) === 0, "cancelling takes an untouched meeting and its schedule entry out of the show");
    await a(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "reopen" }) });
    await a(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "confirm", slotId: slots[0].id, sendInvites: false }) });
    poll = await db.meetingPoll.findUnique({ where: { id } });
    await db.meeting.update({ where: { id: poll.meetingId }, data: { agenda: "1. Set build" } });
    const keepId = poll.meetingId;
    await a(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "cancel", sendInvites: false }) });
    ok(!!(await db.meeting.findUnique({ where: { id: keepId } })) && (await db.event.count({ where: { productionId: show.id } })) === 0, "a meeting someone has started an agenda for stays; only the schedule entry goes");
    ok((await db.meetingPoll.findUnique({ where: { id } })).meetingId === null, "and the poll lets go of it");
  } finally {
    await db.meetingPoll.deleteMany({ where: { title: { startsWith: "MPS " } } });
    for (const pid of prodIds) await db.production.delete({ where: { id: pid } }).catch(() => {});
    if (logoFile) await unlink(join(logoDir, logoFile)).catch(() => {});
    if (logoFile && prodLogoWritten) await unlink(join(prodLogoDir, logoFile)).catch(() => {});
  }
});
