// Marketing stage 2c (6 Dec 2026): website briefs for Claude Code, with the database. Approving a blog
// or case-study post makes its brief; an approver can turn an SEO to-do into one. Each brief is made
// once per post or to-do.
import { prisma } from "@/lib/prisma";
import { briefFromPost, briefText, siteFromSearch } from "@/lib/marketingWebBriefCore";

const origin = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");

/** Make the briefs for newly approved blog posts. Returns how many were made. */
export async function briefsForApprovedPosts(postIds: number[], userId: number | null): Promise<number> {
  if (!postIds.length) return 0;
  const posts = await prisma.marketingPost.findMany({
    where: { id: { in: postIds }, channel: "blog", brandId: { not: null } },
    select: { id: true, brandId: true, title: true, caption: true, link: true, sourceLabel: true },
  });
  let made = 0;
  for (const p of posts) {
    const b = briefFromPost(p);
    try {
      await prisma.marketingWebBrief.create({ data: { ...b, brandId: p.brandId!, sourceType: "post", sourceId: p.id, createdById: userId } });
      made++;
    } catch { /* already has a brief (approved again after a change): keep the first */ }
  }
  return made;
}

/** The full text to copy, with the brand's details and the post's cleared pictures. */
export async function textFor(id: number): Promise<string | null> {
  const w = await prisma.marketingWebBrief.findUnique({
    where: { id },
    select: { id: true, kind: true, title: true, details: true, page: true, sourceType: true, sourceId: true, brand: { select: { name: true, website: true, searchSite: true, voice: true, guidance: true } } },
  });
  if (!w) return null;
  const pictures = w.sourceType === "post" && w.sourceId
    ? (await prisma.marketingPostAsset.findMany({ where: { postId: w.sourceId, asset: { rights: "cleared" } }, select: { asset: { select: { id: true, title: true, fileName: true, needsCredit: true, creditLine: true } } } }))
      .map(({ asset: a }) => ({ name: a.title || a.fileName, url: `${origin()}/api/marketing/assets/${a.id}/file`, credit: a.needsCredit ? a.creditLine : null }))
    : [];
  return briefText({
    ...w,
    brand: { name: w.brand.name, website: w.brand.website ?? siteFromSearch(w.brand.searchSite), voice: w.brand.voice, guidance: w.brand.guidance },
    pictures,
    hubUrl: `${origin()}/marketing?tab=website`,
  });
}
