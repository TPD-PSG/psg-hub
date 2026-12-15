// Assets stage 3 (15 Dec 2026): issuing kit to a person and getting it back, the plain rules. The use
// policy below is Claude's first draft (Toby: "I draft one, you edit"); it becomes version 1 the
// first time it's read, and every edit in Assets › Use policy is a new version.

export const DEFAULT_POLICY = `IT and equipment use policy

This covers every piece of company kit you sign for: laptops, phones, tablets, tools, machines, PPE and anything else on the asset register of Production Solutions Group or The Workshop Stoke.

1. It belongs to the company
The kit stays the company's property. Use it for company work. A little personal use of a laptop or phone is fine if it doesn't get in the way of work, cost the company money or break this policy.

2. Look after it
Keep it clean, safe and with you or locked away. Don't leave it in a vehicle overnight or on show. Use the case or charger it came with. Don't lend it to anyone outside the company.

3. Safety
Only use tools and machines you have been trained and inducted on. Check them before use and don't use anything that is damaged or has a failed or overdue check. Wear the PPE the job needs.

4. Passwords and data
Keep your sign-in private and the screen lock on. Don't turn off security, updates or the company's device management. Keep company data on company systems (Microsoft 365 and the Hub), not on personal accounts or memory sticks. Don't install software that hasn't been approved.

5. If it's lost, stolen or damaged
Tell your manager and the office the same day. If personal data could have been on it, say so straight away: the company has 72 hours to decide whether it has to report a data breach. If it's stolen, report it to the police and pass on the crime reference. The company can lock and wipe a lost laptop or phone.

6. Faults and repairs
Report faults instead of fixing them yourself. Repairs go through the office so warranties and insurance still apply.

7. Giving it back
Hand everything back, with its chargers and cases, when you leave, when you are asked, or when it's replaced. Kit that isn't returned, or is damaged through misuse, may be charged for where the law allows.

8. Checks
The company may check where its kit is and how it is used, to keep it and its data safe.

By signing for kit you confirm you have read and agree to this policy.`;

export const RETURN_CONDITIONS = { good: "Good", damaged: "Damaged", faulty: "Faulty" } as const;
export type ReturnCondition = keyof typeof RETURN_CONDITIONS;
export const isReturnCondition = (c: unknown): c is ReturnCondition => typeof c === "string" && c in RETURN_CONDITIONS;

export class IssueInputError extends Error {}

/** A signature drawn on a pad: a PNG data URL, not too big. */
export function parseSignature(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v)) throw new IssueInputError("The signature didn't come through: sign again");
  if (v.length > 400_000) throw new IssueInputError("The signature is too big: clear it and sign again");
  return v;
}

/** Signing needs the signature and the tick to say they agree to the policy. */
export function parseSigning(b: Record<string, unknown>, required: boolean) {
  const signature = parseSignature(b.signature);
  if (!signature) { if (required) throw new IssueInputError("Sign in the box first"); return null; }
  if (b.agreed !== true) throw new IssueInputError("Tick to agree to the use policy");
  return signature;
}

/** Laptops and phones (and tablets): IT kit that must always show who has it. */
export const isLaptopOrPhone = (a: { type: string; name: string; make?: string | null; model?: string | null }) =>
  a.type === "it" && /\b(laptop|notebook|macbook|thinkpad|latitude|surface|phone|iphone|mobile|galaxy|pixel|tablet|ipad)\b/i.test(`${a.name} ${a.make ?? ""} ${a.model ?? ""}`);

/** Who has it, in words, for the register. */
export function holderText(issue: { personName: string; signedAt: Date | string | null } | null | undefined) {
  if (!issue) return null;
  return issue.signedAt ? issue.personName : `${issue.personName} (not signed yet)`;
}
