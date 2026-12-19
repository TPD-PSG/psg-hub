// Recruitment job previews (19 Dec 2026): a private link that shows a job on the real careers page
// (PSG site, or the TWS site for TWS jobs) whatever its state, draft included, marked as a preview
// and not taking applications. The link is signed, so it can't be guessed from the job number.
import { createHmac, timingSafeEqual } from "node:crypto";

const SITES: Record<string, string> = {
  PSG: process.env.CAREERS_PREVIEW_PSG || "https://www.production-solutions.group",
  TWS: process.env.CAREERS_PREVIEW_TWS || "https://www.workshop-stoke.co.uk",
};

const sign = (id: number) => createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`rec-job-preview:${id}`).digest("base64url").slice(0, 32);

/** The token for a job's preview link: its number and a signature. */
export const previewToken = (id: number) => `${id}.${sign(id)}`;

/** The job number a preview token is for, or null if it isn't a real token. */
export function previewJobId(token: string): number | null {
  const m = /^(\d{1,9})\.([A-Za-z0-9_-]{32})$/.exec(token);
  if (!m || !process.env.AUTH_SECRET) return null;
  const id = Number(m[1]);
  const want = Buffer.from(sign(id)), got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

/** Where a job's preview opens: the careers page of its company's website. */
export const previewUrl = (id: number, code: string) => `${SITES[code] ?? SITES.PSG}/careers/preview/${previewToken(id)}`;
