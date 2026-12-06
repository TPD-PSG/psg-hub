// Marketing stage 3e (6 Dec 2026): the SocialPilot switch-over. SocialPilot keeps running until the
// Hub's own posting has worked for a clean month: every connected LinkedIn, Facebook and Instagram
// account has posted directly for 30 days with no post failing. Then admins are told it's safe to
// cancel; someone cancels the subscription in SocialPilot itself, and presses "SocialPilot is
// cancelled" in the Hub, which takes the SocialPilot link away. No database here, so tests use it.
export const CLEAN_DAYS = 30;
/** At least this many posts have to go out in the clean month, so a quiet month doesn't count. */
export const MIN_POSTS = 4;
const DAY = 86400e3;

export type SwitchPost = { brandId: number | null; channel: string | null; status: string; publishedAt: Date | string | null; updatedAt: Date | string };
export type SwitchAccount = { brandId: number; brand: string; channel: string };
export type AccountState = SwitchAccount & { firstPosted: string | null; lastFailed: string | null; cleanDays: number; postsSinceClean: number; ready: boolean; note: string };

/** Where each connected account is on its clean month. */
export function switchState(accounts: SwitchAccount[], posts: SwitchPost[], now = new Date()): { accounts: AccountState[]; ready: boolean; summary: string } {
  const out = accounts.map(a => {
    const mine = posts.filter(p => p.brandId === a.brandId && p.channel === a.channel);
    const posted = mine.filter(p => p.status === "posted" && p.publishedAt).map(p => new Date(p.publishedAt!).getTime()).sort((x, y) => x - y);
    const failed = mine.filter(p => p.status === "failed").map(p => new Date(p.updatedAt).getTime()).sort((x, y) => x - y);
    const first = posted[0] ?? null;
    const lastFail = failed.length ? failed[failed.length - 1] : null;
    // The clean run starts at the first direct post, or just after the latest failure
    const start = first === null ? null : Math.max(first, lastFail ?? 0);
    const cleanDays = start === null ? 0 : Math.max(0, Math.floor((now.getTime() - start) / DAY));
    const postsSinceClean = start === null ? 0 : posted.filter(t => t >= start).length;
    const ready = cleanDays >= CLEAN_DAYS && postsSinceClean >= MIN_POSTS;
    const note = first === null ? "Nothing posted directly yet"
      : ready ? `Clean for ${cleanDays} days (${postsSinceClean} posts)`
      : cleanDays >= CLEAN_DAYS ? `Clean for ${cleanDays} days, but only ${postsSinceClean} post${postsSinceClean === 1 ? "" : "s"}: needs ${MIN_POSTS}`
      : `${cleanDays} of ${CLEAN_DAYS} clean days${lastFail && lastFail >= first ? " (counting again after a failed post)" : ""}`;
    return { ...a, firstPosted: first === null ? null : new Date(first).toISOString(), lastFailed: lastFail === null ? null : new Date(lastFail).toISOString(), cleanDays, postsSinceClean, ready, note };
  });
  const ready = out.length > 0 && out.every(a => a.ready);
  const summary = !out.length ? "Connect LinkedIn, Facebook or Instagram first: the clean month starts with the first direct post."
    : ready ? "Every connected account has posted directly for a clean month: SocialPilot can be cancelled."
    : `${out.filter(a => a.ready).length} of ${out.length} connected account${out.length === 1 ? "" : "s"} through a clean month.`;
  return { accounts: out, ready, summary };
}
