// Marketing stage 3b (6 Dec 2026): Google Business Profile against Google. Uses the Hub's one Google
// connection (Marketing › SEO › Connect Google, which now also asks for Business Profile). Google
// must first grant PSG's Google Cloud project Business Profile API access (a form; see
// docs/MARKETING_GOOGLE_BUSINESS_SETUP.md): until then every call is refused and the tab says so.
// Hourly on the live server: new reviews are read and the brand's approvers told. Replies go on
// Google only when the approver approves them; posts only when their batch was approved.
import { prisma } from "@/lib/prisma";
import { deliver } from "@/lib/notifyPrefs";
import { liveGoogleToken } from "@/lib/marketingSeo";
import { json } from "@/lib/marketingPosting";
import { extractJson } from "@/lib/claude";
import { REPLY_SCHEMA, REPLY_SYSTEM, cleanReply, gbpPostBody, replyPrompt, reviewFrom, startStatus, validLocation, type GoogleReview } from "@/lib/marketingGbpCore";

const V4 = "https://mybusiness.googleapis.com/v4";
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

export type GbpLocation = { name: string; title: string; reviewUrl: string | null; address: string | null };

/** Every location the connected Google account manages, across its accounts (for each brand's choice). */
export async function listLocations(): Promise<GbpLocation[]> {
  const token = await liveGoogleToken();
  const accounts = await json(await fetch("https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20", { headers: auth(token) }));
  const out: GbpLocation[] = [];
  for (const a of (accounts.accounts ?? []) as { name: string }[]) {
    let page: string | undefined;
    for (let i = 0; i < 10; i++) {
      const q = new URLSearchParams({ readMask: "name,title,storefrontAddress,metadata", pageSize: "100", ...(page ? { pageToken: page } : {}) });
      const x = await json(await fetch(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?${q}`, { headers: auth(token) }));
      for (const l of (x.locations ?? []) as { name: string; title?: string; storefrontAddress?: { addressLines?: string[]; locality?: string; postalCode?: string }; metadata?: { newReviewUri?: string } }[]) {
        const addr = l.storefrontAddress ? [...(l.storefrontAddress.addressLines ?? []), l.storefrontAddress.locality, l.storefrontAddress.postalCode].filter(Boolean).join(", ") : null;
        out.push({ name: `${a.name}/${l.name}`, title: l.title ?? l.name, reviewUrl: l.metadata?.newReviewUri ?? null, address: addr });
      }
      page = x.nextPageToken;
      if (!page) break;
    }
  }
  await prisma.marketingGoogle.update({ where: { id: 1 }, data: { gbpLocations: JSON.stringify(out) } });
  return out;
}

async function tellApprovers(brandId: number, title: string, body: string) {
  const named = await prisma.marketingBrandApprover.findMany({ where: { brandId }, select: { userId: true } });
  const users = named.length ? named.map(a => a.userId) : (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id);
  await deliver(users.map(userId => ({ userId, kind: "marketing_reviews" as const, link: "/marketing?tab=email", title: title.slice(0, 160), body }))).catch(e => console.error("[marketing reviews alert]", e instanceof Error ? e.message : e));
}

export type ReviewRun = { brands: number; added: number; failed: string[] };

/** Read each brand's recent Google reviews (the newest 50, which covers an hour easily). */
export async function runReviews(): Promise<ReviewRun> {
  const out: ReviewRun = { brands: 0, added: 0, failed: [] };
  const g = await prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { gbpAllowed: true, refreshEnc: true } });
  if (!g?.gbpAllowed || !g.refreshEnc) return out;
  const brands = await prisma.marketingBrand.findMany({ where: { active: true, gbpLocation: { not: null } }, select: { id: true, name: true, gbpLocation: true } });
  if (!brands.length) return out;
  const token = await liveGoogleToken();
  for (const b of brands) {
    try {
      out.brands++;
      const x = await json(await fetch(`${V4}/${b.gbpLocation}/reviews?pageSize=50&orderBy=updateTime%20desc`, { headers: auth(token) }));
      for (const raw of (x.reviews ?? []) as GoogleReview[]) {
        const r = reviewFrom(raw);
        if (!r.reviewId) continue;
        const had = await prisma.marketingReview.findUnique({ where: { brandId_reviewId: { brandId: b.id, reviewId: r.reviewId } } });
        if (!had) {
          await prisma.marketingReview.create({ data: { brandId: b.id, ...r, status: startStatus(r.theirReply) } });
          out.added++;
          if (!r.theirReply) await tellApprovers(b.id, `New Google review for ${b.name}: ${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}`, `${r.reviewer}${r.comment ? `: "${r.comment.slice(0, 200)}"` : " left stars only"}. Reply on Marketing › Email, Google & reviews.`);
        } else {
          // Edited on Google, or answered there by hand
          const answeredElsewhere = r.theirReply && !["replied", "approved"].includes(had.status);
          await prisma.marketingReview.update({ where: { id: had.id }, data: { reviewer: r.reviewer, rating: r.rating, comment: r.comment, reviewedAt: r.reviewedAt, theirReply: r.theirReply, ...(answeredElsewhere ? { status: "replied" } : {}) } });
        }
      }
      await prisma.marketingBrand.update({ where: { id: b.id }, data: { gbpLastRunAt: new Date(), gbpLastError: null } });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      out.failed.push(`${b.name}: ${msg}`);
      await prisma.marketingBrand.update({ where: { id: b.id }, data: { gbpLastError: msg.slice(0, 500) } }).catch(() => {});
    }
  }
  return out;
}

/** Approved: put the reply on Google. A failure stays on the review with a Try again button. */
export async function postReply(reviewId: number): Promise<{ ok: boolean; error?: string }> {
  const r = await prisma.marketingReview.findUnique({ where: { id: reviewId }, include: { brand: { select: { name: true, gbpLocation: true } } } });
  if (!r || r.status !== "approved" || !r.replyDraft) return { ok: false, error: "Only an approved reply can go on Google" };
  try {
    if (!r.brand.gbpLocation) throw new Error("The brand has no Google location chosen");
    const g = await prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { gbpAllowed: true } });
    if (!g?.gbpAllowed) throw new Error("Google isn't connected with Business Profile access: connect it on the SEO tab, then Try again");
    const token = await liveGoogleToken();
    await json(await fetch(`${V4}/${r.brand.gbpLocation}/reviews/${encodeURIComponent(r.reviewId)}/reply`, { method: "PUT", headers: auth(token), body: JSON.stringify({ comment: r.replyDraft }) }));
    await prisma.$transaction([
      prisma.marketingReview.update({ where: { id: r.id }, data: { status: "replied", theirReply: r.replyDraft, repliedAt: new Date(), lastError: null } }),
      prisma.marketingAudit.create({ data: { action: "posted", userId: r.approvedById, brandName: r.brand.name, channel: "google_business", title: `Reply to ${r.reviewer}'s review`, detail: r.replyDraft.slice(0, 300) } }),
    ]);
    return { ok: true };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await prisma.marketingReview.update({ where: { id: r.id }, data: { status: "failed", lastError: msg } });
    return { ok: false, error: msg };
  }
}

/** "Draft with the bot": one short Claude call for this review, in the brand's voice. */
export async function draftReply(reviewId: number): Promise<string> {
  const r = await prisma.marketingReview.findUnique({ where: { id: reviewId }, include: { brand: { select: { name: true, voice: true, guidance: true } } } });
  if (!r) throw new Error("That review has gone");
  const x = await extractJson<unknown>({ model: "claude-sonnet-5-5", system: REPLY_SYSTEM, content: [{ type: "text", text: replyPrompt({ brand: r.brand.name, voice: r.brand.voice, guidance: r.brand.guidance, reviewer: r.reviewer, rating: r.rating, comment: r.comment }) }], schema: REPLY_SCHEMA as unknown as Record<string, unknown>, effort: "low", maxTokens: 1500, feature: "marketing-review-reply" });
  const reply = cleanReply(x);
  if (!reply) throw new Error("The bot didn't write a reply: write one yourself");
  return reply;
}

/** An approved post on the Google channel, as a Google update. */
export async function postToGoogle(location: string, p: { text: string; link: string | null; pictureUrl: string | null }): Promise<{ externalId: string; url: string | null }> {
  if (!validLocation(location)) throw new Error("The brand has no Google location chosen");
  const g = await prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { gbpAllowed: true } });
  if (!g?.gbpAllowed) throw new Error("Google isn't connected with Business Profile access");
  const token = await liveGoogleToken();
  const x = await json(await fetch(`${V4}/${location}/localPosts`, { method: "POST", headers: auth(token), body: JSON.stringify(gbpPostBody(p)) }));
  return { externalId: String(x.name ?? ""), url: x.searchUrl ?? null };
}
