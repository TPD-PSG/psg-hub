// Marketing stage 3b (6 Dec 2026): Google Business Profile, kept free of the database so tests can
// check it. Each brand picks its Google location; approved posts on the "Google" channel go out as
// Google updates, and Google reviews come in hourly. A reply to a review is written by a person or
// drafted by the bot, approved by the brand's approver, and only then put on Google. Reviews are
// never written or posted on anyone's behalf: the Hub only replies, as the business.

export const REVIEW_STATUSES = [
  { key: "new", label: "Needs a reply", color: "#f59e0b" },
  { key: "draft", label: "Reply drafted", color: "#a78bfa" },
  { key: "approved", label: "Approved: going on Google", color: "#60a5fa" },
  { key: "replied", label: "Replied", color: "#10b981" },
  { key: "failed", label: "Couldn't reply", color: "#ef4444" },
  { key: "skipped", label: "No reply needed", color: "#6b7280" },
] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number]["key"];
export const reviewStatus = (k: string) => REVIEW_STATUSES.find(s => s.key === k) ?? REVIEW_STATUSES[0];

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
export const starNumber = (s: unknown) => STARS[String(s)] ?? 0;
export const REPLY_MAX = 4000; // Google allows 4,096 bytes
export const POST_MAX = 1500; // a Google update's text

/** A location's full name for the v4 reviews and posts API: accounts/1/locations/2. */
export function locationPath(account: string, location: string): string | null {
  const a = /^accounts\/(\d+)$/.exec(account)?.[1];
  const l = /^(?:accounts\/\d+\/)?locations\/(\d+)$/.exec(location)?.[1];
  return a && l ? `accounts/${a}/locations/${l}` : null;
}
export const validLocation = (s: unknown): s is string => typeof s === "string" && /^accounts\/\d+\/locations\/\d+$/.test(s);

export type GoogleReview = {
  reviewId?: string; name?: string; starRating?: string; comment?: string; createTime?: string; updateTime?: string;
  reviewer?: { displayName?: string; isAnonymous?: boolean }; reviewReply?: { comment?: string; updateTime?: string };
};

/** A review as the Hub keeps it. Google adds "(Translated by Google)" text to some: keep only the original. */
export function reviewFrom(r: GoogleReview) {
  const original = (r.comment ?? "").split(/\n\n\(Translated by Google\)/)[0].replace(/^\(Original\)\n/, "").trim();
  return {
    reviewId: String(r.reviewId ?? r.name?.split("/").pop() ?? ""),
    reviewer: r.reviewer?.isAnonymous ? "A Google user" : (r.reviewer?.displayName?.trim() || "A Google user").slice(0, 120),
    rating: starNumber(r.starRating),
    comment: original ? original.slice(0, 4000) : null,
    reviewedAt: new Date(r.updateTime ?? r.createTime ?? Date.now()),
    theirReply: r.reviewReply?.comment?.trim() ? r.reviewReply.comment.trim().slice(0, 4096) : null,
  };
}

/** What a newly seen review starts as: already answered on Google (by hand), or waiting for a reply. */
export const startStatus = (theirReply: string | null): ReviewStatus => (theirReply ? "replied" : "new");

/** A reply from the page: some words, not too long. */
export function replyInput(v: unknown): { reply: string } | { error: string } {
  const reply = typeof v === "string" ? v.trim().replace(/\n{3,}/g, "\n\n") : "";
  if (reply.length < 2) return { error: "Write the reply first" };
  if (Buffer.byteLength(reply, "utf8") > REPLY_MAX) return { error: `Too long for Google: keep it under ${REPLY_MAX} characters` };
  return { reply };
}

/** A Google update from an approved post: its text, a "Learn more" button to its link, and a picture. */
export function gbpPostBody(p: { text: string; link: string | null; pictureUrl: string | null }) {
  const summary = p.text.length > POST_MAX ? `${p.text.slice(0, POST_MAX - 1).trimEnd()}…` : p.text;
  return {
    languageCode: "en-GB",
    topicType: "STANDARD",
    summary,
    ...(p.link && /^https:\/\//.test(p.link) ? { callToAction: { actionType: "LEARN_MORE", url: p.link } } : {}),
    ...(p.pictureUrl ? { media: [{ mediaFormat: "PHOTO", sourceUrl: p.pictureUrl }] } : {}),
  };
}

/** Counts for the brand's card: average stars and how many still need a reply. */
export function reviewFigures(rows: { rating: number; status: string }[]) {
  const rated = rows.filter(r => r.rating > 0);
  return {
    count: rows.length,
    average: rated.length ? Math.round((rated.reduce((a, r) => a + r.rating, 0) / rated.length) * 10) / 10 : null,
    waiting: rows.filter(r => r.status === "new" || r.status === "draft" || r.status === "failed").length,
  };
}

// ── The bot's reply draft (only when someone presses "Draft with the bot") ─────────────────────
export const REPLY_SCHEMA = { type: "object", properties: { reply: { type: "string" } }, required: ["reply"], additionalProperties: false } as const;

export const REPLY_SYSTEM = `You draft a business's public reply to a Google review, for a person to check before it is posted.
Rules:
- Reply as the business, warmly and briefly (2 to 4 sentences), in British English, in the brand's voice.
- Use only what the review says and the brand notes you're given. Never invent facts, names, dates, offers, refunds or promises.
- Thank them. If they name a person or a job, you may mention it as they put it.
- For a poor review: apologise for their experience without admitting fault or arguing, and invite them to get in touch directly so it can be put right. Don't repeat any complaint in detail.
- Never include phone numbers, prices or anyone's personal details, and never ask for a better rating.
- No hashtags, no emojis, no sign-off name.`;

export function replyPrompt(o: { brand: string; voice: string | null; guidance: string | null; reviewer: string; rating: number; comment: string | null }): string {
  return [
    `Brand: ${o.brand}`,
    o.voice ? `Brand voice: ${o.voice}` : null,
    o.guidance ? `Brand notes: ${o.guidance}` : null,
    `Review by ${o.reviewer}: ${o.rating} star${o.rating === 1 ? "" : "s"}.`,
    o.comment ? `What they wrote:\n"""\n${o.comment}\n"""` : "They left stars only, no words.",
    "Draft the reply.",
  ].filter(Boolean).join("\n");
}

/** The bot's answer, tidied; nothing but the reply text. */
export function cleanReply(x: unknown): string | null {
  const r = (x as { reply?: unknown } | null)?.reply;
  if (typeof r !== "string") return null;
  const t = r.trim().replace(/^["“]|["”]$/g, "").trim();
  return t.length >= 2 ? t.slice(0, REPLY_MAX) : null;
}
