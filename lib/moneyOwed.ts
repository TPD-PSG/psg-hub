// Money owed (5 Dec 2026): the rules, free of the database so tests can check them.
//   Unpaid sales invoices and invoiced PM fee stages, aged by how far past due they are, and the
//   reminder email Finance checks before it's sent (never sent on its own).

export const BUCKETS = [
  { key: "not_due", label: "Not due yet" },
  { key: "d1_30", label: "1–30 days over" },
  { key: "d31_60", label: "31–60 days over" },
  { key: "d61_90", label: "61–90 days over" },
  { key: "d90", label: "Over 90 days" },
] as const;
export type BucketKey = (typeof BUCKETS)[number]["key"];

const DAY = 86400e3;
const dayOf = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** When it's due: its due date, else 30 days after it was issued (or made). */
export function dueOf(i: { dueDate?: Date | null; issueDate?: Date | null; createdAt?: Date | null }): Date | null {
  if (i.dueDate) return i.dueDate;
  const from = i.issueDate ?? i.createdAt ?? null;
  return from ? new Date(from.getTime() + 30 * DAY) : null;
}

/** Whole days past due (0 or less = not due yet). */
export function daysOver(due: Date | null, today = new Date()): number {
  if (!due) return 0;
  return Math.round((dayOf(today) - dayOf(due)) / DAY);
}

export function bucketOf(days: number): BucketKey {
  if (days <= 0) return "not_due";
  if (days <= 30) return "d1_30";
  if (days <= 60) return "d31_60";
  if (days <= 90) return "d61_90";
  return "d90";
}

/** Totals per bucket, and overall. */
export function bucketTotals(rows: { bucket: BucketKey; gross: number }[]) {
  const t = Object.fromEntries(BUCKETS.map(b => [b.key, 0])) as Record<BucketKey, number>;
  let all = 0;
  for (const r of rows) { t[r.bucket] = Math.round((t[r.bucket] + r.gross) * 100) / 100; all += r.gross; }
  return { ...t, all: Math.round(all * 100) / 100 };
}

/** Which kind of unpaid thing a key is: "inv:12" (a sales invoice) or "fee:5" (a PM fee stage). */
export function parseOwedKey(k: unknown): { kind: "inv" | "fee"; id: number } | null {
  const m = typeof k === "string" ? k.match(/^(inv|fee):(\d+)$/) : null;
  return m ? { kind: m[1] as "inv" | "fee", id: Number(m[2]) } : null;
}

const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const longDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** A reminder for Finance to check and send. Firmer the more it's been chased by email, and the later it is. */
export function reminderDraft(o: {
  party: string; reference: string | null; description: string; gross: number; due: Date | null; daysOver: number;
  emailsSent: number; company: string; signOff: string;
}) {
  const ref = o.reference ? `invoice ${o.reference}` : `our invoice for ${o.description}`;
  const dueText = o.due ? (o.daysOver > 0 ? `was due on ${longDate(o.due)}` : `is due on ${longDate(o.due)}`) : "is now due";
  const stage = o.daysOver <= 0 ? 0 : o.emailsSent >= 2 || o.daysOver > 60 ? 2 : o.emailsSent >= 1 || o.daysOver > 30 ? 1 : 0;
  const subject = stage === 2 ? `Overdue: ${o.reference ? `invoice ${o.reference}` : "our invoice"} (${money(o.gross)})`
    : `${stage === 1 ? "Second reminder" : "Reminder"}: ${o.reference ? `invoice ${o.reference}` : "our invoice"} from ${o.company}`;
  const lines = stage === 0
    ? [
      "Hello,",
      `Just a friendly reminder that ${ref} for ${money(o.gross)} ${dueText}.`,
      "If it's already been paid, thank you, and please ignore this. If you need a copy of the invoice, just reply and we'll send it over.",
    ]
    : stage === 1
      ? [
        "Hello,",
        `We've not yet received payment for ${ref} for ${money(o.gross)}, which ${dueText}.`,
        "Could you let us know when we can expect payment? If there's a problem with the invoice, please reply and we'll sort it out.",
      ]
      : [
        "Hello,",
        `${ref[0].toUpperCase()}${ref.slice(1)} for ${money(o.gross)} ${dueText} and is now ${o.daysOver} days overdue.`,
        "Please arrange payment straight away, or reply today to tell us when it will be paid. If there's a reason it's being held, we'd like to know so we can resolve it.",
      ];
  // 18 Dec 2026: no sign-off here: Finance's PSG or TWS signature ("Kind regards, Finance") is added as it's sent
  return { subject, body: lines.join("\n\n") };
}

/** Plain text to simple HTML for the email (escaped, paragraphs kept). */
export function textToHtml(t: string) {
  const esc = t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc.split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
}
