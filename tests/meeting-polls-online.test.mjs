import { run } from "./lib.mjs";
import { linksReady, makeOnline, moveOnline, deleteOnline, checkOnline, teamsEventBody, zoomMeetingBody, clearTokens } from "../lib/onlineMeetings.ts";

// Meeting polls (Dec 2026), stage 5: Teams and Zoom links made when a poll's time is picked, moved
// when the time moves, deleted when the meeting's off. Microsoft and Zoom are never called here:
// the requests go to a stand-in, and the local Hub has neither set up.
export default () => run("meeting-polls-online", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── A stand-in for Microsoft and Zoom ──────────────────────────────────────
  const calls = [];
  let reply = () => null;
  const fake = async (url, init = {}) => {
    const c = { url: String(url), method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ? (typeof init.body === "string" ? init.body : String(init.body)) : null };
    calls.push(c);
    const r = reply(c);
    if (r) return new Response(r.body == null ? null : JSON.stringify(r.body), { status: r.status ?? 200 });
    if (c.url.includes("oauth2/v2.0/token") || c.url.includes("zoom.us/oauth/token")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
    return new Response("{}", { status: 500 });
  };
  const env = { AZURE_TENANT_ID: "t", AZURE_CLIENT_ID: "c", AZURE_CLIENT_SECRET: "s", MEETING_LINKS_TEAMS: "on", ZOOM_ACCOUNT_ID: "acc", ZOOM_CLIENT_ID: "zid", ZOOM_CLIENT_SECRET: "zsec", TEAMS_HOST_EMAIL: "meetings@example.test", ZOOM_HOST_EMAIL: "zoomhost@example.test" };
  const m = { title: "Design meeting", start: "2027-03-02T10:00:00.000Z", lengthMins: 90, note: "Bring the model", hostEmail: "owner@example.test" };

  // ── The rules ──────────────────────────────────────────────────────────────
  ok(JSON.stringify(linksReady({})) === '{"teams":false,"zoom":false}' && linksReady({ ...env, MEETING_LINKS_TEAMS: undefined }).teams === false && linksReady(env).teams && linksReady(env).zoom, "Teams links need the Microsoft app and the switch; Zoom needs its three keys");
  const tb = teamsEventBody(m);
  ok(tb.isOnlineMeeting === true && tb.onlineMeetingProvider === "teamsForBusiness" && tb.start.dateTime === "2027-03-02T10:00:00" && tb.end.dateTime === "2027-03-02T11:30:00" && tb.start.timeZone === "UTC" && !("attendees" in tb), "a Teams meeting at the right time, with no attendees (the Hub sends the invites)");
  const zb = zoomMeetingBody(m);
  ok(zb.type === 2 && zb.start_time === "2027-03-02T10:00:00Z" && zb.duration === 90 && zb.settings.waiting_room === true && zb.settings.join_before_host === false, "a Zoom meeting at the right time and length, with a waiting room");

  // Teams
  clearTokens(); calls.length = 0;
  reply = c => c.url.endsWith("/users/owner%40example.test/events") ? { body: { id: "ev1", onlineMeeting: { joinUrl: "https://teams.microsoft.com/l/meetup-join/abc" } } } : null;
  let r = await makeOnline("teams", m, env, fake);
  ok(r.ok && r.joinUrl.includes("teams.microsoft.com") && r.id === "ev1" && r.host === "owner@example.test", "Teams: the meeting is made in the organiser's calendar and its join link comes back");
  const post = calls.find(c => c.method === "POST" && c.url.includes("/events"));
  ok(post?.headers.Authorization === "Bearer tok" && JSON.parse(post.body).subject === "Design meeting", "with the Hub's Microsoft sign-in");
  clearTokens(); calls.length = 0;
  reply = c => c.url.includes("/users/owner%40example.test/") ? { status: 404, body: { error: { message: "mailbox not found" } } } : c.url.endsWith("/users/meetings%40example.test/events") ? { body: { id: "ev2", onlineMeeting: { joinUrl: "https://teams.microsoft.com/l/x" } } } : null;
  r = await makeOnline("teams", m, env, fake);
  ok(r.ok && r.host === "meetings@example.test", "an organiser with no Microsoft 365 mailbox: the meeting mailbox hosts it");
  clearTokens();
  reply = c => c.url.includes("/events") && c.method === "POST" ? { status: 403, body: { error: { message: "Access denied" } } } : null;
  r = await makeOnline("teams", m, env, fake);
  ok(!r.ok && r.error.includes("Calendars.ReadWrite"), "if the app isn't allowed yet, it says which permission is missing");
  clearTokens();
  reply = c => c.url.endsWith("/events") ? { body: { id: "ev3" } } : c.url.includes("/events/ev3?") ? { body: { onlineMeeting: { joinUrl: "https://teams.microsoft.com/l/late" } } } : null;
  r = await makeOnline("teams", m, env, fake);
  ok(r.ok && r.joinUrl.endsWith("/late"), "a link that comes a moment later is fetched");

  // Zoom
  clearTokens(); calls.length = 0;
  reply = c => c.url.includes("/users/owner%40example.test/meetings") ? { status: 404, body: { code: 1001, message: "User does not exist" } } : c.url.includes("/users/zoomhost%40example.test/meetings") ? { status: 201, body: { id: 987654321, join_url: "https://us02web.zoom.us/j/987654321" } } : null;
  r = await makeOnline("zoom", m, env, fake);
  ok(r.ok && r.id === "987654321" && r.host === "zoomhost@example.test" && r.joinUrl.includes("zoom.us/j/"), "Zoom: an organiser who isn't on PSG's Zoom account is covered by the Zoom host");
  const tok = calls.find(c => c.url.includes("zoom.us/oauth/token"));
  ok(tok && tok.url.includes("grant_type=account_credentials") && tok.url.includes("account_id=acc") && tok.headers.Authorization === `Basic ${Buffer.from("zid:zsec").toString("base64")}`, "with Zoom's Server-to-Server sign-in");

  // Move and delete
  calls.length = 0;
  reply = c => (c.method === "PATCH" || c.method === "DELETE") ? { status: 204 } : null;
  ok((await moveOnline("zoom", "987654321", "zoomhost@example.test", { ...m, start: "2027-03-03T14:00:00.000Z" }, env, fake)).ok && JSON.parse(calls.at(-1).body).start_time === "2027-03-03T14:00:00Z" && calls.at(-1).url.endsWith("/meetings/987654321"), "moving the time moves the Zoom meeting");
  ok((await moveOnline("teams", "ev1", "owner@example.test", { ...m, start: "2027-03-03T14:00:00.000Z" }, env, fake)).ok && JSON.parse(calls.at(-1).body).start.dateTime === "2027-03-03T14:00:00", "and the Teams one");
  ok((await deleteOnline("teams", "ev1", "owner@example.test", env, fake)).ok && calls.at(-1).method === "DELETE", "cancelling deletes it");
  reply = c => c.method === "DELETE" ? { status: 404 } : null;
  ok((await deleteOnline("zoom", "1", "me", env, fake)).ok, "one already deleted by hand is fine");
  calls.length = 0;
  ok(!(await makeOnline("zoom", m, {}, fake)).ok && !(await deleteOnline("teams", "x", "y", {}, fake)).ok && calls.length === 0, "nothing is called when it isn't set up");
  clearTokens();
  reply = c => c.url.endsWith("/v2/users/me") ? { body: { id: "u" } } : null;
  ok((await checkOnline("zoom", null, env, fake)).ok && calls.every(c => c.method !== "POST" || c.url.includes("oauth")), "the admin check only reads (it makes nothing)");

  // ── Through the API (the local Hub has neither set up) ──────────────────────
  const [free, client, member, admin] = users;
  try {
    const mm = await login(member.email), a = await login(admin.email), f = await login(free.email);
    const memberName = (await db.user.findUnique({ where: { id: member.id } })).name;
    const t1 = "2027-05-04T09:00:00.000Z", t2 = "2027-05-05T13:00:00.000Z";
    let res = await mm("/api/meeting-polls", { method: "POST", body: JSON.stringify({ title: "MPO Teams meeting", lengthMins: 60, whereKind: "teams", slots: [t1, t2], invitees: [{ userId: free.id }, { name: "Outside Olly", email: "olly@example.test" }] }) });
    const { id } = await res.json();
    const slots = await db.meetingPollSlot.findMany({ where: { pollId: id }, orderBy: { startAt: "asc" } });
    let j = await (await mm(`/api/meeting-polls/${id}`)).json();
    ok(j.autoLinks && j.autoLinks.teams === false && j.autoLinks.zoom === false, "the organiser's page knows whether the Hub can make the link");
    ok(!("autoLinks" in (await (await f(`/api/meeting-polls/${id}`)).json())), "invitees don't");
    j = await (await mm(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "confirm", slotId: slots[0].id, videoLink: "", makeLink: true, sendInvites: false }) })).json();
    ok(j.poll?.status === "confirmed" && j.poll.videoLink === null && /aren't set up/.test(j.linkError ?? ""), "asking for a link before it's set up still confirms the time, and says to paste one");

    // As if the Hub had made a Teams meeting in the organiser's calendar
    await db.meetingPoll.update({ where: { id }, data: { videoLink: "https://teams.microsoft.com/l/meetup-join/made", onlineProvider: "teams", onlineId: "ev-test", onlineHost: member.email } });
    j = await (await mm(`/api/meeting-polls/${id}`)).json();
    ok(j.poll.onlineProvider === "teams" && memberName && !j.invite.to.includes(memberName) && j.invite.to.includes("Outside Olly"), "a Teams meeting the Hub made is already in the organiser's calendar, so they're not sent the invite too");
    j = await (await mm(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "update", videoLink: "https://teams.microsoft.com/l/meetup-join/made", sendInvites: false }) })).json();
    ok(j.poll.videoLink.endsWith("/made") && j.poll.onlineProvider === "teams", "saving without a new link keeps the Hub's link");
    j = await (await mm(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "cancel", sendInvites: false }) })).json();
    let row = await db.meetingPoll.findUnique({ where: { id } });
    ok(j.poll.status === "cancelled" && row.onlineId === null && row.onlineProvider === null && row.videoLink === null && /couldn't be deleted/.test(j.linkError ?? ""), "cancelling lets go of the meeting; if it can't be deleted, the organiser is told to delete it themselves");
    await mm(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "reopen" }) });
    await db.meetingPoll.update({ where: { id }, data: { status: "confirmed", confirmedSlotId: slots[0].id, videoLink: "https://teams.microsoft.com/l/meetup-join/made", onlineProvider: "teams", onlineId: "ev-test", onlineHost: member.email } });
    j = await (await mm(`/api/meeting-polls/${id}`, { method: "PATCH", body: JSON.stringify({ action: "update", videoLink: "https://teams.microsoft.com/l/meetup-join/pasted", sendInvites: false }) })).json();
    row = await db.meetingPoll.findUnique({ where: { id } });
    ok(row.videoLink?.endsWith("/pasted") && row.onlineId === null && j.invite?.to.includes(memberName), "a link pasted by hand replaces the Hub's, and the organiser gets the invite again");

    // Hub Settings
    ok((await mm("/api/admin/meeting-links")).status === 403, "only admins see the Teams and Zoom links settings");
    j = await (await a("/api/admin/meeting-links")).json();
    ok(j.teams?.ready === false && j.zoom?.ready === false, "which shows whether each is on");
    res = await a("/api/admin/meeting-links", { method: "POST", body: JSON.stringify({ provider: "zoom" }) });
    ok(res.status === 502 && (await res.json()).check?.error === "Not set up", "and checking one that isn't set up says so (nothing is called)");
  } finally {
    await db.meetingPoll.deleteMany({ where: { title: { startsWith: "MPO " } } });
  }
});
