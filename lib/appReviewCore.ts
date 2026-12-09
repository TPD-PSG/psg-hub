// Phone apps stage 9: the store reviewers' sample logins (rules only; lib/appReview does the rest).
import crypto from "crypto";

export const REVIEW_EMAILS = { psg: "psg-review@app-review.invalid", tws: "tws-review@app-review.invalid" } as const;

export const isReviewEmail = (email: string) => (Object.values(REVIEW_EMAILS) as string[]).includes(email.trim().toLowerCase());

/** The fixed code from APP_REVIEW_CODE: six figures, or null (the review sign-in is off). */
export const readReviewCode = (raw: string | undefined | null) => { const c = (raw ?? "").trim(); return /^\d{6}$/.test(c) ? c : null; };

/** Whether this is a review login with the right fixed code. */
export function reviewCodeOk(email: string, code: string, want: string | null): boolean {
  if (!want || !isReviewEmail(email) || code.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(code), Buffer.from(want));
}
