// Marketing bot (stage 1c, 6 Dec 2026): finds things in the Hub worth a post, drafts them with
// Claude in each brand's voice, and gathers them into one batch per week (Monday to Sunday). It
// runs Thursday night from the daily job and emails the approvers on Friday. It never posts:
// everything it makes waits in the batch for a person to approve (stage 1d).
import { prisma } from "@/lib/prisma";
import { dealFacts } from "@/lib/dealPostCore";
import { campaignLines, matchCampaign } from "@/lib/marketingCampaignCore";
import { campaignsBetween } from "@/lib/marketingCampaigns";
import { extractJson } from "@/lib/claude";
import { sendEmail } from "@/lib/mail";
import { deliver, wantsEmail } from "@/lib/notifyPrefs";
import {
  BOT_SYSTEM, DRAFT_SCHEMA, LOOK_BACK_DAYS, batchEmail, botPrompt, cleanDrafts, nextWeekStart,
  type OfferedAsset, type Source,
} from "@/lib/marketingBotCore";

type BrandRow = { id: number; name: string; voice: string | null; guidance: string | null; entityId: number | null; channels: { platform: string }[] };

/** The brand a record belongs to: its company's brand, else the first brand (PSG). */
function brandFor(brands: BrandRow[], entityId: number | null | undefined): number | null {
  return brands.find(b => entityId != null && b.entityId === entityId)?.id ?? brands[0]?.id ?? null;
}

const day = (d: Date | null | undefined) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" }) : null);

/**
 * Things from the last two weeks worth a post that haven't had one yet, plus unused briefs and
 * posts sent back by the approver. Brand limits (people limited to companies) are applied by callers.
 */
export async function findSources(now = new Date()): Promise<Source[]> {
  const since = new Date(now.getTime() - LOOK_BACK_DAYS * 86400e3);
  const brands = await activeBrands();
  const out: Source[] = [];
  const iso = (d: Date) => d.toISOString();

  // Finished TWS builds
  const builds = await prisma.jobStage.findMany({
    where: { stage: "finished", status: "done", completedAt: { gte: since, lte: now } },
    select: { completedAt: true, job: { select: { id: true, title: true, entityId: true, client: { select: { name: true } } } } },
  });
  for (const b of builds) {
    out.push({
      key: `tws_build:${b.job.id}`, type: "tws_build", id: b.job.id, label: b.job.title, brandId: brandFor(brands, b.job.entityId), productionId: null, when: iso(b.completedAt!),
      facts: [`The workshop finished building "${b.job.title}"`, b.job.client?.name ? `for ${b.job.client.name}` : null, `on ${day(b.completedAt)}.`].filter(Boolean).join(" "),
      check: b.job.client?.name ? `Check ${b.job.client.name} is happy to be named` : null,
    });
  }

  // Shows that closed
  const shows = await prisma.production.findMany({
    where: { status: "closed", archived: false, updatedAt: { gte: since, lte: now } },
    select: { id: true, name: true, type: true, venue: true, venueRef: { select: { name: true } }, startDate: true, endDate: true, entityId: true, marketingSignedOffAt: true },
  });
  for (const p of shows) {
    const venue = p.venueRef?.name ?? p.venue;
    out.push({
      key: `show_closed:${p.id}`, type: "show_closed", id: p.id, label: p.name, brandId: brandFor(brands, p.entityId), productionId: p.id, when: iso(p.endDate ?? now),
      facts: [`"${p.name}" (${p.type})`, venue ? `at ${venue}` : null, p.startDate && p.endDate ? `ran from ${day(p.startDate)} to ${day(p.endDate)}.` : "has closed.", "PSG worked on the production."].filter(Boolean).join(" "),
      check: p.marketingSignedOffAt ? null : "The client hasn't given Marketing sign-off for this show yet",
    });
  }

  // New rental stock, one item per company
  const stock = await prisma.rentalProduct.findMany({ where: { createdAt: { gte: since, lte: now } }, select: { id: true, name: true, category: true, entityId: true, createdAt: true }, orderBy: { id: "asc" } });
  const byCo = new Map<number, typeof stock>();
  for (const s of stock) byCo.set(s.entityId, [...(byCo.get(s.entityId) ?? []), s]);
  for (const [entityId, items] of byCo) {
    const last = items[items.length - 1];
    const names = items.slice(0, 12).map(i => (i.category ? `${i.name} (${i.category})` : i.name));
    out.push({
      key: `rental_stock:${last.id}`, type: "rental_stock", id: last.id, label: items.length === 1 ? last.name : `${items.length} new items`, brandId: brandFor(brands, entityId), productionId: null, when: iso(last.createdAt),
      facts: `New to the hire stock: ${names.join(", ")}${items.length > 12 ? ` and ${items.length - 12} more` : ""}.`,
    });
  }

  // Tenders won
  const tenders = await prisma.tender.findMany({ where: { outcome: "won", resultAt: { gte: since, lte: now } }, select: { id: true, title: true, buyer: true, venue: true, resultAt: true } });
  for (const t of tenders) {
    out.push({
      key: `tender_won:${t.id}`, type: "tender_won", id: t.id, label: t.title, brandId: brands[0]?.id ?? null, productionId: null, when: iso(t.resultAt!),
      facts: [`PSG won the tender "${t.title}"`, t.buyer ? `from ${t.buyer}` : null, t.venue ? `(${t.venue})` : null, `on ${day(t.resultAt)}.`].filter(Boolean).join(" "),
      check: "Check the buyer allows the win to be announced",
    });
  }

  // BD deals won (14 Dec 2026): moved to Won in the last two weeks
  const deals = await prisma.opportunity.findMany({ where: { stage: "won", stageChangedAt: { gte: since, lte: now } }, select: { id: true, title: true, type: true, lostReason: true, entityId: true, stageChangedAt: true, client: { select: { name: true } }, entity: { select: { name: true } } } });
  for (const d of deals) {
    out.push({
      key: `deal_won:${d.id}`, type: "deal_won", id: d.id, label: d.title, brandId: brandFor(brands, d.entityId), productionId: null, when: iso(d.stageChangedAt!),
      facts: dealFacts({ id: d.id, title: d.title, type: d.type, clientName: d.client?.name ?? null, companyName: d.entity?.name ?? null, reason: d.lostReason }),
      check: d.client?.name ? `Check ${d.client.name} is happy for the win to be announced` : "Check the client is happy for the win to be announced",
    });
  }

  // New people on the team
  const people = await prisma.staffProfile.findMany({ where: { archived: false, createdAt: { gte: since, lte: now } }, select: { id: true, name: true, primaryDiscipline: true, entityId: true, createdAt: true, entity: { select: { name: true } } } });
  for (const p of people) {
    out.push({
      key: `new_team:${p.id}`, type: "new_team", id: p.id, label: p.name, brandId: brandFor(brands, p.entityId), productionId: null, when: iso(p.createdAt),
      facts: [`${p.name} has joined ${p.entity.name}`, p.primaryDiscipline ? `(${p.primaryDiscipline})` : null].filter(Boolean).join(" ") + ".",
      check: `Ask ${p.name} before naming them in a post`,
    });
  }

  // Leave out anything that already has a post
  const used = await prisma.marketingPost.findMany({
    where: { sourceType: { in: ["tws_build", "show_closed", "rental_stock", "tender_won", "deal_won", "new_team"] }, sourceId: { in: out.map(s => s.id) } },
    select: { sourceType: true, sourceId: true },
  });
  const usedKeys = new Set(used.map(u => `${u.sourceType}:${u.sourceId}`));
  const fresh = out.filter(s => !usedKeys.has(s.key));

  // Briefs not yet drafted, and posts the approver sent back
  const briefs = await prisma.marketingBrief.findMany({ where: { usedAt: null }, select: { id: true, text: true, brandId: true, productionId: true, createdAt: true, createdBy: { select: { name: true } } }, orderBy: { id: "asc" } });
  for (const b of briefs) {
    fresh.push({ key: `brief:${b.id}`, type: "brief", id: b.id, label: b.text.slice(0, 60), brandId: b.brandId ?? brands[0]?.id ?? null, productionId: b.productionId, when: iso(b.createdAt), facts: briefFacts(b.createdBy?.name, b.text) });
  }
  const back = await prisma.marketingPost.findMany({ where: { status: "sent_back" }, select: SENT_BACK_SELECT });
  for (const p of back) fresh.push(sentBackSource(p));
  return fresh.sort((a, b) => b.when.localeCompare(a.when));
}

const briefFacts = (who: string | null | undefined, text: string) => `Brief from ${who ?? "the team"} (do exactly what it asks): ${text}`;

const SENT_BACK_SELECT = { id: true, title: true, caption: true, channel: true, brandId: true, productionId: true, sentBackNote: true, updatedAt: true } as const;
type SentBackRow = { id: number; title: string; caption: string | null; channel: string | null; brandId: number | null; productionId: number | null; sentBackNote: string | null; updatedAt: Date };

/** A post the approver sent back, as an item for the bot to rewrite using their note. */
function sentBackSource(p: SentBackRow): Source {
  return {
    key: `sent_back:${p.id}`, type: "sent_back", id: p.id, label: p.title, brandId: p.brandId, productionId: p.productionId, when: p.updatedAt.toISOString(),
    facts: `Earlier draft for ${p.channel ?? "a channel"}: "${(p.caption ?? "").slice(0, 1500)}". The approver's note, which says what they want instead (follow it; it may ask for a different post altogether): ${p.sentBackNote?.trim() || "(no note)"}. Write one replacement post for the same channel.`,
  };
}

const ukDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const addDaysYmd = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

function activeBrands(): Promise<BrandRow[]> {
  return prisma.marketingBrand.findMany({
    where: { active: true },
    select: { id: true, name: true, voice: true, guidance: true, entityId: true, channels: { select: { platform: true } } },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
}

export type BuildResult = { batchId: number; weekStart: string; drafted: number; brands: { name: string; posts: number; error?: string }[] };
type Drafter = (system: string, prompt: string) => Promise<unknown>;

const claudeDrafter: Drafter = (system, prompt) =>
  extractJson<unknown>({ model: "claude-sonnet-5-5", system, content: [{ type: "text", text: prompt }], schema: DRAFT_SCHEMA, effort: "medium", maxTokens: 12000, feature: "marketing-bot" });

/**
 * Build (or add to) the batch for a week. Each brand is drafted on its own, so one failing doesn't
 * stop the rest; the failure is kept on the batch. A brand with nothing to post about isn't sent to
 * Claude at all.
 */
export async function buildBatch(weekStart: string, opts: { userId?: number | null; now?: Date; draft?: Drafter } = {}): Promise<BuildResult> {
  const now = opts.now ?? new Date();
  const draft = opts.draft ?? claudeDrafter;
  const batch = await prisma.marketingBatch.upsert({ where: { weekStart }, create: { weekStart, createdById: opts.userId ?? null }, update: {} });
  const sources = await findSources(now);
  const brands = await activeBrands();
  const result: BuildResult = { batchId: batch.id, weekStart, drafted: 0, brands: [] };
  const errors: string[] = [];

  for (const brand of brands) {
    const mine = sources.filter(s => s.brandId === brand.id);
    const channels = brand.channels.map(c => c.platform).filter(c => c !== "google_ads");
    if (!mine.length || !channels.length) continue;
    const prodIds = [...new Set(mine.map(s => s.productionId).filter((x): x is number => x != null))];
    const assets: OfferedAsset[] = await prisma.marketingAsset.findMany({
      where: { rights: "cleared", kind: { not: "video" }, OR: [{ brandId: brand.id, productionId: null }, ...(prodIds.length ? [{ productionId: { in: prodIds } }] : [])] },
      select: { id: true, title: true, needsCredit: true, creditLine: true, productionId: true },
      orderBy: { id: "desc" }, take: 60,
    });
    const history = (await prisma.marketingPost.findMany({ where: { brandId: brand.id, status: { in: ["posted", "scheduled", "approved"] } }, select: { caption: true }, orderBy: { id: "desc" }, take: 10 })).map(p => p.caption ?? "").filter(Boolean);
    // Campaigns running in the week for this brand (stage 2d)
    const campaigns = (await campaignsBetween(weekStart, addDaysYmd(weekStart, 6))).filter(c => c.brandIds.includes(brand.id));
    let drafts;
    try {
      const raw = await draft(BOT_SYSTEM, botPrompt({ ...brand, channels }, weekStart, mine, assets, history, campaignLines(campaigns)));
      drafts = cleanDrafts(raw, { weekStart, channels, sources: mine, assets });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(`${brand.name}: ${msg}`);
      result.brands.push({ name: brand.name, posts: 0, error: msg });
      continue;
    }
    const byKey = new Map(mine.map(s => [s.key, s]));
    let n = 0;
    const doneSentBack = new Set<number>();
    for (const d of drafts) {
      const src = byKey.get(d.sourceKey)!;
      if (src.type === "sent_back") {
        // The sent-back post itself is rewritten, once, on its own channel
        if (doneSentBack.has(src.id)) continue;
        const old = await prisma.marketingPost.findUnique({ where: { id: src.id }, select: { channel: true, status: true, notes: true } });
        if (!old || old.status !== "sent_back" || old.channel !== d.channel) continue;
        doneSentBack.add(src.id);
        await prisma.$transaction([
          prisma.marketingPostAsset.deleteMany({ where: { postId: src.id } }),
          prisma.marketingPost.update({
            where: { id: src.id },
            data: { caption: d.caption, title: d.title, scheduledAt: d.scheduledAt, status: "in_batch", batchId: batch.id, byBot: true, notes: [old.notes, d.notes].filter(Boolean).join(" · ") || null, assets: { create: d.assetIds.map(assetId => ({ assetId })) } },
          }),
        ]);
        n++;
        continue;
      }
      await prisma.marketingPost.create({
        data: {
          title: d.title, caption: d.caption, channel: d.channel, status: "in_batch", scheduledAt: d.scheduledAt, brandId: brand.id, productionId: src.productionId,
          batchId: batch.id, byBot: true, sourceType: src.type === "brief" ? "brief" : src.type, sourceId: src.id, sourceLabel: src.label, notes: d.notes,
          campaignId: matchCampaign(campaigns, { brandId: brand.id, channel: d.channel, day: ukDay(d.scheduledAt) }),
          assets: { create: d.assetIds.map(assetId => ({ assetId })) },
        },
      });
      n++;
    }
    const briefIds = mine.filter(s => s.type === "brief" && drafts.some(d => d.sourceKey === s.key)).map(s => s.id);
    if (briefIds.length) await prisma.marketingBrief.updateMany({ where: { id: { in: briefIds } }, data: { usedAt: now, batchId: batch.id } });
    result.drafted += n;
    result.brands.push({ name: brand.name, posts: n });
  }
  await prisma.marketingBatch.update({ where: { id: batch.id }, data: { builtAt: now, error: errors.length ? errors.join("\n").slice(0, 2000) : null } });
  return result;
}

export type BriefDraftResult = { ok: true; posts: number; batchId: number; weekStart: string } | { ok: false; error: string };

/**
 * Draft one brief straight away (19 Dec 2026), instead of waiting for Thursday. Its posts go into
 * next week's batch to be approved like any other. If the bot fails, the brief stays waiting and
 * Thursday's run drafts it.
 */
export async function draftBriefNow(briefId: number, opts: { now?: Date; draft?: Drafter } = {}): Promise<BriefDraftResult> {
  const now = opts.now ?? new Date();
  const draft = opts.draft ?? claudeDrafter;
  const b = await prisma.marketingBrief.findUnique({ where: { id: briefId }, select: { id: true, text: true, brandId: true, productionId: true, usedAt: true, createdAt: true, createdBy: { select: { name: true } } } });
  if (!b || b.usedAt) return { ok: false, error: "This brief has already been drafted" };
  const brands = await activeBrands();
  const brand = brands.find(x => x.id === b.brandId) ?? (b.brandId == null ? brands[0] : undefined);
  if (!brand) return { ok: false, error: "The brief's brand isn't active, so the bot can't draft it" };
  const channels = brand.channels.map(c => c.platform).filter(c => c !== "google_ads");
  if (!channels.length) return { ok: false, error: `${brand.name} has no channels set up, so there's nowhere to draft it for` };
  const weekStart = nextWeekStart(now);
  const src: Source = { key: `brief:${b.id}`, type: "brief", id: b.id, label: b.text.slice(0, 60), brandId: brand.id, productionId: b.productionId, when: b.createdAt.toISOString(), facts: briefFacts(b.createdBy?.name, b.text) };
  const assets: OfferedAsset[] = await prisma.marketingAsset.findMany({
    where: { rights: "cleared", kind: { not: "video" }, OR: [{ brandId: brand.id, productionId: null }, ...(b.productionId ? [{ productionId: b.productionId }] : [])] },
    select: { id: true, title: true, needsCredit: true, creditLine: true, productionId: true },
    orderBy: { id: "desc" }, take: 60,
  });
  const history = (await prisma.marketingPost.findMany({ where: { brandId: brand.id, status: { in: ["posted", "scheduled", "approved"] } }, select: { caption: true }, orderBy: { id: "desc" }, take: 10 })).map(p => p.caption ?? "").filter(Boolean);
  const campaigns = (await campaignsBetween(weekStart, addDaysYmd(weekStart, 6))).filter(c => c.brandIds.includes(brand.id));
  let drafts;
  try {
    const raw = await draft(BOT_SYSTEM, botPrompt({ ...brand, channels }, weekStart, [src], assets, history, campaignLines(campaigns)));
    drafts = cleanDrafts(raw, { weekStart, channels, sources: [src], assets });
  } catch (e) {
    return { ok: false, error: `The bot couldn't draft it just now (${e instanceof Error ? e.message : String(e)}). It's saved and will be drafted on Thursday.` };
  }
  if (!drafts.length) return { ok: false, error: "The bot didn't come back with a usable post. The brief is saved and will be drafted on Thursday." };
  const batch = await prisma.marketingBatch.upsert({ where: { weekStart }, create: { weekStart }, update: {} });
  const taken = await prisma.$transaction(async tx => {
    // Only once, even if Thursday's run or a second press got there first
    const n = await tx.marketingBrief.updateMany({ where: { id: b.id, usedAt: null }, data: { usedAt: now, batchId: batch.id } });
    if (!n.count) return false;
    for (const d of drafts) {
      await tx.marketingPost.create({
        data: {
          title: d.title, caption: d.caption, channel: d.channel, status: "in_batch", scheduledAt: d.scheduledAt, brandId: brand.id, productionId: b.productionId,
          batchId: batch.id, byBot: true, sourceType: "brief", sourceId: b.id, sourceLabel: src.label, notes: d.notes,
          campaignId: matchCampaign(campaigns, { brandId: brand.id, channel: d.channel, day: ukDay(d.scheduledAt) }),
          assets: { create: d.assetIds.map(assetId => ({ assetId })) },
        },
      });
    }
    await tx.marketingBatch.update({ where: { id: batch.id }, data: { approvedAt: null, approvedById: null } });
    return true;
  });
  if (!taken) return { ok: false, error: "This brief has already been drafted" };
  return { ok: true, posts: drafts.length, batchId: batch.id, weekStart };
}

export type RedraftResult = { ok: true; title: string } | { ok: false; error: string };

/**
 * Redraft one rejected post straight away (19 Dec 2026), instead of waiting for the weekly run.
 * The post must already be sent back with the approver's note. It is rewritten in place on the same
 * channel and goes back into its batch to be approved; it keeps its time if that hasn't passed. If
 * the bot fails, the post stays sent back, so the weekly run still picks it up.
 */
export async function redraftPost(postId: number, opts: { now?: Date; draft?: Drafter } = {}): Promise<RedraftResult> {
  const now = opts.now ?? new Date();
  const draft = opts.draft ?? claudeDrafter;
  const post = await prisma.marketingPost.findUnique({
    where: { id: postId },
    select: { ...SENT_BACK_SELECT, status: true, notes: true, scheduledAt: true, batch: { select: { id: true, weekStart: true } }, brand: { select: { id: true, name: true, voice: true, guidance: true } } },
  });
  if (!post || post.status !== "sent_back") return { ok: false, error: "This post isn't waiting to be redrafted" };
  if (!post.brand || !post.channel) return { ok: false, error: "This post has no brand or channel, so the bot can't redraft it" };
  const brand = post.brand;
  const channel = post.channel;
  const weekStart = post.batch?.weekStart ?? nextWeekStart(now);
  const src = sentBackSource(post);
  const assets: OfferedAsset[] = await prisma.marketingAsset.findMany({
    where: { rights: "cleared", kind: { not: "video" }, OR: [{ brandId: brand.id, productionId: null }, ...(post.productionId ? [{ productionId: post.productionId }] : [])] },
    select: { id: true, title: true, needsCredit: true, creditLine: true, productionId: true },
    orderBy: { id: "desc" }, take: 60,
  });
  const history = (await prisma.marketingPost.findMany({ where: { brandId: brand.id, status: { in: ["posted", "scheduled", "approved"] } }, select: { caption: true }, orderBy: { id: "desc" }, take: 10 })).map(p => p.caption ?? "").filter(Boolean);
  let d;
  try {
    const raw = await draft(BOT_SYSTEM, botPrompt({ ...brand, channels: [channel] }, weekStart, [src], assets, history));
    d = cleanDrafts(raw, { weekStart, channels: [channel], sources: [src], assets })[0];
  } catch (e) {
    return { ok: false, error: `The bot couldn't redraft it just now (${e instanceof Error ? e.message : String(e)}). It stays sent back and will be redrafted in the weekly run.` };
  }
  if (!d) return { ok: false, error: "The bot didn't come back with a usable post. It stays sent back and will be redrafted in the weekly run." };
  const keepTime = post.scheduledAt && post.scheduledAt > now ? post.scheduledAt : d.scheduledAt;
  const batchId = post.batch?.id ?? (await prisma.marketingBatch.upsert({ where: { weekStart }, create: { weekStart }, update: {} })).id;
  const done = await prisma.$transaction(async tx => {
    // Only if nobody changed it meanwhile
    const n = await tx.marketingPost.updateMany({ where: { id: post.id, status: "sent_back" }, data: { status: "in_batch" } });
    if (!n.count) return false;
    await tx.marketingPostAsset.deleteMany({ where: { postId: post.id } });
    await tx.marketingPost.update({
      where: { id: post.id },
      data: { caption: d.caption, title: d.title, scheduledAt: keepTime, batchId, byBot: true, attempts: 0, lastError: null, notes: [...new Set([post.notes, d.notes].flatMap(x => (x ? x.split(" · ") : [])))].join(" · ") || null, assets: { create: d.assetIds.map(assetId => ({ assetId })) } },
    });
    await tx.marketingBatch.update({ where: { id: batchId }, data: { approvedAt: null, approvedById: null } });
    await tx.marketingAudit.create({ data: { userId: null, action: "redrafted", postId: post.id, batchId, brandName: brand.name, channel, title: d.title, detail: "Redrafted straight away from the approver's note" } });
    return true;
  });
  return done ? { ok: true, title: d.title } : { ok: false, error: "Someone changed this post while it was being redrafted. Reload to see it." };
}

/** Who approves a brand: its named approvers, or with none named, the admins. */
async function approversOf(brandIds: number[]): Promise<number[]> {
  const ids = new Set<number>();
  let admins: number[] | null = null;
  for (const brandId of brandIds) {
    const named = await prisma.marketingBrandApprover.findMany({ where: { brandId }, select: { userId: true } });
    if (named.length) named.forEach(a => ids.add(a.userId));
    else {
      admins ??= (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id);
      admins.forEach(a => ids.add(a));
    }
  }
  return [...ids];
}

/** Friday: tell the approvers the batch is ready (once per batch). Returns how many were told. */
export async function announceBatch(weekStart: string): Promise<number> {
  const batch = await prisma.marketingBatch.findUnique({ where: { weekStart }, select: { id: true, emailedAt: true, approvedAt: true } });
  if (!batch || batch.emailedAt || batch.approvedAt) return 0;
  const posts = await prisma.marketingPost.findMany({ where: { batchId: batch.id, status: "in_batch" }, select: { brandId: true, brand: { select: { name: true } } } });
  if (!posts.length) return 0;
  const counts = new Map<number, { name: string; posts: number }>();
  for (const p of posts) if (p.brandId) counts.set(p.brandId, { name: p.brand!.name, posts: (counts.get(p.brandId)?.posts ?? 0) + 1 });
  const userIds = await approversOf([...counts.keys()]);
  const link = `/marketing?tab=approvals&batch=${batch.id}`;
  const base = process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
  const mail = batchEmail({ weekStart, link: `${base}${link}`, brands: [...counts.values()] });
  // Mark it first, so a second run the same day never sends twice
  await prisma.marketingBatch.update({ where: { id: batch.id }, data: { emailedAt: new Date() } });
  await deliver(userIds.map(userId => ({ userId, title: mail.subject, link, kind: "marketing_batch" as const })));
  const settings = await prisma.marketingSettings.findUnique({ where: { id: 1 }, select: { emailBatch: true } });
  if (settings?.emailBatch !== false) {
    const want = await wantsEmail(userIds, "marketing_batch");
    const users = await prisma.user.findMany({ where: { id: { in: userIds.filter(u => want.has(u)) } }, select: { email: true } });
    for (const u of users) {
      if (!u.email) continue;
      await sendEmail({ to: u.email, subject: mail.subject, html: mail.html }).catch(e => console.error("[marketing batch email]", e instanceof Error ? e.message : e));
    }
  }
  return userIds.length;
}
