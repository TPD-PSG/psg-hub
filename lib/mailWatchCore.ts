// The rules for watching the reports inbox (lib/mailWatch.ts), free of the network so tests can check them.

/** How long each subscription asks for (Microsoft allows just under 7 days for mail). */
export const WATCH_DAYS = 3;

/** Renew when it has less than a day left (scheduled imports run every 5–15 minutes, so there's plenty of room). */
export function needsRenewal(expires: string | Date, now = new Date()) {
  const t = new Date(expires).getTime();
  return !Number.isFinite(t) || t - now.getTime() < 86400e3;
}

/** New emails in the mailbox's inbox. */
export const watchResource = (mailbox: string) => `users/${mailbox}/mailFolders('inbox')/messages`;

/** Microsoft's first call checks the address works: it must get its token straight back as plain text. */
export function validationReply(url: string): string | null {
  const t = new URL(url).searchParams.get("validationToken");
  return t && t.length <= 1024 ? t : null;
}
