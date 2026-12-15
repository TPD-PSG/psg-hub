// "Email venue" on a tour stop (15 Dec 2026, Toby): a new email in Outlook with the venue's key technical
// contacts in To. Technical = a role that reads like production, technical, stage, LX, sound, flys, get-in
// or crew; if a venue has none of those, every contact with an email, then the venue's own email.
export type MailContact = { name: string; role?: string | null; email?: string | null };

const TECH = /tech|production|prod\b|stage|\blx\b|light|sound|audio|\bav\b|fly|flies|rigg|get[- ]?in|crew|carpent|electric|building|operations|venue manager|head of/i;

export function venueEmailTo(contacts: MailContact[], venueEmail?: string | null): string[] {
  const withMail = contacts.filter(c => c.email && /\S+@\S+\.\S+/.test(c.email));
  const tech = withMail.filter(c => TECH.test(c.role ?? ""));
  const list = (tech.length ? tech : withMail).map(c => c.email!.trim());
  if (!list.length && venueEmail?.trim()) list.push(venueEmail.trim());
  return [...new Set(list.map(e => e.toLowerCase()))].map(e => list.find(x => x.toLowerCase() === e)!);
}

export function venueMailto(to: string[], subject: string, body = ""): string {
  const q = [`subject=${encodeURIComponent(subject)}`, ...(body ? [`body=${encodeURIComponent(body)}`] : [])].join("&");
  return `mailto:${to.map(encodeURIComponent).join(",")}?${q}`;
}
