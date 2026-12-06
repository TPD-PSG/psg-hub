import { run } from "./lib.mjs";
import { switchState, CLEAN_DAYS, MIN_POSTS } from "../lib/marketingSwitchCore.ts";

// Marketing stage 3e (6 Dec 2026): the SocialPilot switch-over. The Hub only reports on the clean
// month and remembers that someone cancelled SocialPilot; it never touches the subscription. The
// setting is put back as it was at the end.
export default () => run("marketing-switch-over", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const now = new Date("2027-03-01T09:00:00Z");
  const ago = n => new Date(now.getTime() - n * 86400e3);
  const acct = [{ brandId: 1, brand: "PSG", channel: "linkedin" }, { brandId: 1, brand: "PSG", channel: "instagram" }];
  const posted = (channel, days) => ({ brandId: 1, channel, status: "posted", publishedAt: ago(days), updatedAt: ago(days) });
  const failed = (channel, days) => ({ brandId: 1, channel, status: "failed", publishedAt: null, updatedAt: ago(days) });

  // ── The rules ───────────────────────────────────────────────────────────
  ok(!switchState([], [], now).ready && /Connect LinkedIn/.test(switchState([], [], now).summary), "with nothing connected, it isn't ready and says why");
  const weekly = ch => [35, 28, 21, 14, 7, 1].map(d => posted(ch, d));
  let s = switchState(acct, [...weekly("linkedin"), ...weekly("instagram")], now);
  ok(s.ready && s.accounts.every(a => a.cleanDays === 35 && a.ready), `${CLEAN_DAYS} clean days of direct posting on every account: ready`);
  s = switchState(acct, [...weekly("linkedin"), posted("instagram", 10), posted("instagram", 3)], now);
  ok(!s.ready && s.accounts[0].ready && !s.accounts[1].ready && /10 of 30/.test(s.accounts[1].note) && /1 of 2/.test(s.summary), "every connected account has to get there, not just one");
  s = switchState(acct.slice(0, 1), [...weekly("linkedin"), failed("linkedin", 5)], now);
  ok(!s.ready && s.accounts[0].cleanDays === 5 && /counting again after a failed post/.test(s.accounts[0].note), "a failed post starts the month again");
  s = switchState(acct.slice(0, 1), [posted("linkedin", 40), posted("linkedin", 39)], now);
  ok(!s.ready && new RegExp(`needs ${MIN_POSTS}`).test(s.accounts[0].note), `a quiet month doesn't count: at least ${MIN_POSTS} posts`);
  s = switchState(acct.slice(0, 1), [...weekly("linkedin"), { ...posted("linkedin", 3), brandId: 2 }, failed("facebook", 2)], now);
  ok(s.ready, "other brands' accounts and other channels don't affect this one");

  // ── Through the Hub ─────────────────────────────────────────────────────
  const before = await db.marketingSettings.findUnique({ where: { id: 1 } });
  try {
    const a = await login(admin.email);
    const c = await login(client.email);
    const m = await login(member.email);
    ok((await m("/api/marketing/switch-over")).status === 403, "people without Marketing can't see it");
    const st = await json(await a("/api/marketing/switch-over"));
    ok(Array.isArray(st.accounts) && typeof st.summary === "string" && st.cleanDays === CLEAN_DAYS && st.admin === true, "Overview shows each connected account's clean month");
    ok((await c("/api/marketing/switch-over", { method: "POST", body: JSON.stringify({ cancelled: true }) })).status === 403, "only admins say SocialPilot is cancelled");
    ok((await a("/api/marketing/switch-over", { method: "POST", body: JSON.stringify({ cancelled: "yes" }) })).status === 400, "it has to be yes or no");
    let r = await a("/api/marketing/switch-over", { method: "POST", body: JSON.stringify({ cancelled: true }) });
    ok(r.status === 200 && (await json(r)).cancelledAt && !(await (await a("/marketing")).text()).includes("app.socialpilot.co"), "once cancelled, the SocialPilot link goes from the Marketing page");
    r = await a("/api/marketing/switch-over", { method: "POST", body: JSON.stringify({ cancelled: false }) });
    ok(r.status === 200 && !(await json(r)).cancelledAt && (await (await a("/marketing")).text()).includes("app.socialpilot.co"), "and comes back if that was pressed by mistake");
  } finally {
    await db.marketingAudit.deleteMany({ where: { channel: "socialpilot", userId: admin.id } });
    if (before) await db.marketingSettings.update({ where: { id: 1 }, data: { switchReadyAt: before.switchReadyAt, socialPilotCancelledAt: before.socialPilotCancelledAt, socialPilotCancelledBy: before.socialPilotCancelledBy } });
    else await db.marketingSettings.deleteMany({ where: { id: 1 } });
  }
});
