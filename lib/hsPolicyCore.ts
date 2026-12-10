// Group H&S stage 2 (10 Dec 2026): the policy's plain rules, shared by routes, pages, the PDF and tests.

/** The group policy is reviewed every year (build plan, "Rules"). */
export const REVIEW_MONTHS = 12;
/** "Review due" shows this many days before the review date. */
export const REVIEW_SOON_DAYS = 60;

export type PolicyState = "none" | "in_date" | "review_soon" | "overdue";
export const POLICY_STATE_LABEL: Record<PolicyState, string> = { none: "Not issued in the Hub yet", in_date: "In date", review_soon: "Review due soon", overdue: "Annual review overdue" };

export function policyState(current: { reviewDue: Date | string | null } | null, now = new Date()): PolicyState {
  if (!current) return "none";
  if (!current.reviewDue) return "in_date";
  const left = new Date(current.reviewDue).getTime() - now.getTime();
  if (left < 0) return "overdue";
  return left <= REVIEW_SOON_DAYS * 86400e3 ? "review_soon" : "in_date";
}

/** The review date a newly issued version gets: a year on. */
export function reviewDate(issued: Date): Date {
  const d = new Date(issued);
  d.setMonth(d.getMonth() + REVIEW_MONTHS);
  return d;
}

/** A policy under the group policy: still to write (no register entry), or the register's own state. */
export type SubPolicyState = "to_write" | "in_date" | "review_due" | "overdue" | "no_date";
export const SUB_STATE_LABEL: Record<SubPolicyState, string> = { to_write: "To write", in_date: "In date", review_due: "Review due", overdue: "Review overdue", no_date: "No review date" };
export function subPolicyState(item: { reviewAt: Date | string | null; expiresAt: Date | string | null } | null, now = new Date()): SubPolicyState {
  if (!item) return "to_write";
  const d = item.reviewAt ?? item.expiresAt;
  if (!d) return "no_date";
  const left = new Date(d).getTime() - now.getTime();
  if (left < 0) return "overdue";
  return left <= REVIEW_SOON_DAYS * 86400e3 ? "review_due" : "in_date";
}

export const SECTIONS = [
  { key: "statement", title: "Statement of intent", hint: "The commitment, signed by the director." },
  { key: "generalPolicy", title: "General policy", hint: "What the group sets out to do on health and safety." },
  { key: "arrangementsText", title: "Arrangements", hint: "How we do it: risk assessment, training, PPE, incidents, first aid, fire. The organisation table and site arrangements print with it." },
] as const;
export type SectionKey = (typeof SECTIONS)[number]["key"];

/** What issuing needs: every section written. Returns what's missing, in plain words. */
export function missingToIssue(v: Partial<Record<SectionKey, string | null>>): string[] {
  return SECTIONS.filter(s => !(v[s.key] ?? "").trim()).map(s => s.title);
}

export type PolicySnapshot = {
  roles: { title: string; who: string; covers: string | null }[];
  sites: { id: number; name: string }[];
  arrangements: { label: string; values: Record<string, string> }[];
};
