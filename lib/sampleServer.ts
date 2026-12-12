// Scenic samples and the designer portal on the server (TWS stage rework step 3, 1 Dec 2026).
// Staff see everything; the designer (a contact on the build with the designer or assistant
// designer role and an email) sees only the rounds that have been sent to them, never the recipe
// or method. Designers come in by their private link (no login) or by a Hub login with the same
// email as the contact.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { notify } from "@/lib/clientPortal";
import { workshopManagers } from "@/lib/workshopCalendar";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { tagsOf, samplingCompleteBlock, SAMPLE_STATUS, answerBlock, afterAnswer } from "@/lib/samples";
import { spaceLogoUrl } from "@/lib/entities";
import { NextResponse } from "next/server";
import { staffForWorkshop } from "@/lib/staffServer";
import { portalPieces } from "@/lib/approvalServer";

export const DESIGNER_ROLES = ["designer", "assistant_designer"];
export const newPortalToken = () => crypto.randomBytes(24).toString("base64url");

/** The build's designers (contacts with an email), each with a private link. */
export async function designersOf(jobId: number) {
  const contacts = await prisma.jobContact.findMany({ where: { jobId, role: { in: DESIGNER_ROLES } }, select: { id: true, name: true, email: true, role: true, portalToken: true } });
  for (const c of contacts) if (c.email && !c.portalToken) c.portalToken = (await prisma.jobContact.update({ where: { id: c.id }, data: { portalToken: newPortalToken() }, select: { portalToken: true } })).portalToken;
  const emails = contacts.map(c => c.email?.toLowerCase()).filter((e): e is string => !!e);
  const users = emails.length ? await prisma.user.findMany({ where: { email: { in: emails }, deactivatedAt: null }, select: { id: true, email: true } }) : [];
  return contacts.map(c => ({ ...c, userId: users.find(u => u.email.toLowerCase() === c.email?.toLowerCase())?.id ?? null }));
}

const imageUrl = (id: number, token?: string) => `/api/sample-images/${id}${token ? `?t=${encodeURIComponent(token)}` : ""}`;

const SAMPLE_INCLUDE = {
  images: { orderBy: [{ round: "asc" as const }, { createdAt: "asc" as const }], select: { id: true, round: true, caption: true, tags: true, createdAt: true } },
  rounds: { orderBy: { round: "asc" as const } },
  part: { select: { id: true, label: true } },
};

/** Everything for staff: samples by piece, with recipes, methods, every image and round. */
export async function staffSamples(jobId: number) {
  const [samples, parts, designers] = await Promise.all([
    prisma.buildSample.findMany({ where: { jobId }, include: SAMPLE_INCLUDE, orderBy: { createdAt: "asc" } }),
    prisma.buildPart.findMany({ where: { jobId }, select: { id: true, label: true }, orderBy: { createdAt: "asc" } }),
    designersOf(jobId),
  ]);
  return {
    parts,
    designers: designers.map(d => ({ id: d.id, name: d.name, email: d.email, role: d.role, link: d.portalToken ? `/designer-link/${d.portalToken}` : null, hasLogin: !!d.userId })),
    samples: samples.map(s => ({ ...s, images: s.images.map(i => ({ ...i, tags: tagsOf(i.tags), url: imageUrl(i.id) })) })),
    completeBlock: samplingCompleteBlock(samples),
  };
}

/** What the designer sees of a build: rounds sent to them, their answers, and approved samples. */
export async function portalBuild(jobId: number, token?: string) {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { id: true, number: true, title: true, forProduction: { select: { name: true } }, entity: { select: { name: true, shortName: true, slug: true, color: true, logoMime: true, updatedAt: true, hasSpace: true } } },
  });
  if (!job) return null;
  const samples = await prisma.buildSample.findMany({ where: { jobId, rounds: { some: {} } }, include: SAMPLE_INCLUDE, orderBy: { createdAt: "asc" } });
  return {
    pieces: await portalPieces(jobId, token),
    job: { id: job.id, number: job.number, title: job.title, production: job.forProduction?.name ?? null },
    workshop: job.entity ? { name: job.entity.name, color: job.entity.color, logoUrl: !job.entity.logoMime ? null : token ? `/api/designer-link/${encodeURIComponent(token)}/logo` : spaceLogoUrl({ ...job.entity, slug: job.entity.slug }) } : null,
    samples: samples.map(s => {
      const sentRounds = new Set(s.rounds.map(r => r.round));
      return {
        id: s.id, name: s.name, piece: s.part?.label ?? null, status: s.status, statusLabel: SAMPLE_STATUS[s.status as keyof typeof SAMPLE_STATUS] ?? s.status,
        round: s.round, maxRounds: s.maxRounds, approvedImageId: s.approvedImageId, approvedAt: s.approvedAt, approvedBy: s.approvedBy,
        rounds: s.rounds.map(r => ({ round: r.round, sentAt: r.sentAt, respondedAt: r.respondedAt, respondedBy: r.respondedBy, outcome: r.outcome, chosenImageId: r.chosenImageId, feedback: r.feedback,
          images: s.images.filter(i => i.round === r.round).map(i => ({ id: i.id, caption: i.caption, url: imageUrl(i.id, token) })) })),
        // (never the recipe, method or tags; only images in rounds that were sent)
        waiting: s.status === "with_designer" && sentRounds.has(s.round),
      };
    }),
  };
}

/**
 * Samples a build has sent to its designer, for a head of department on the build (2 Dec 2026):
 * every sent round with its images and the designer's answer, plus the recipe and method. Rounds
 * not sent yet aren't included.
 */
export async function sentSamples(jobId: number) {
  const samples = await prisma.buildSample.findMany({ where: { jobId, rounds: { some: {} } }, include: SAMPLE_INCLUDE, orderBy: { createdAt: "asc" } });
  return samples.map(s => ({
    id: s.id, name: s.name, piece: s.part?.label ?? null, status: s.status, statusLabel: SAMPLE_STATUS[s.status as keyof typeof SAMPLE_STATUS] ?? s.status,
    round: s.round, maxRounds: s.maxRounds, recipe: s.recipe, method: s.method, approvedImageId: s.approvedImageId, approvedAt: s.approvedAt, approvedBy: s.approvedBy,
    rounds: s.rounds.map(r => ({ round: r.round, sentAt: r.sentAt, respondedAt: r.respondedAt, respondedBy: r.respondedBy, outcome: r.outcome, chosenImageId: r.chosenImageId, feedback: r.feedback,
      images: s.images.filter(i => i.round === r.round).map(i => ({ id: i.id, caption: i.caption, url: imageUrl(i.id) })) })).reverse(),
  }));
}

/** Builds a signed-in person is the designer on (their email is on a designer contact). */
export async function designerJobsFor(email: string | null | undefined) {
  if (!email) return [];
  const rows = await prisma.jobContact.findMany({ where: { role: { in: DESIGNER_ROLES }, email: { equals: email.toLowerCase() }, job: { status: { not: "cancelled" } } }, select: { name: true, job: { select: { id: true, number: true, title: true, samples: { select: { status: true } }, parts: { select: { approval: { select: { status: true } } } } } } } });
  const seen = new Set<number>();
  return rows.filter(r => !seen.has(r.job.id) && seen.add(r.job.id)).map(r => ({ id: r.job.id, number: r.job.number, title: r.job.title, as: r.name, waiting: r.job.samples.filter(s => s.status === "with_designer").length + r.job.parts.filter(p => p.approval?.status === "with_designer").length }));
}

/** The signed-in designer for a build, or null. */
export async function designerByLogin(jobId: number) {
  const session = await auth();
  const email = (session?.user as { email?: string } | undefined)?.email?.toLowerCase();
  if (!email) return null;
  return prisma.jobContact.findFirst({ where: { jobId, role: { in: DESIGNER_ROLES }, email }, select: { id: true, name: true, jobId: true } });
}
/** The designer behind a private link, or null. */
export async function designerByToken(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  // A finished or cancelled build's links stop working 90 days after it was last changed (13 Dec 2026, round 5 audit)
  const d = await prisma.jobContact.findFirst({ where: { portalToken: token, role: { in: DESIGNER_ROLES } }, select: { id: true, name: true, jobId: true, job: { select: { status: true, updatedAt: true } } } });
  if (!d) return null;
  if (d.job && d.job.status !== "active" && Date.now() - d.job.updatedAt.getTime() > 90 * 86400e3) return null;
  return { id: d.id, name: d.name, jobId: d.jobId };
}

/** Tell the designers a round is waiting: their Hub notifications, and email (with their link) when the Hub can send it. */
export async function tellDesigners(jobId: number, what: string, kind: "samples" | "pieces" = "samples") {
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { title: true } });
  const ds = await designersOf(jobId);
  const heading = kind === "pieces" ? "Finished pieces to approve" : "Samples to look at";
  await notify(ds.map(d => d.userId), { title: `${heading}: ${job?.title ?? "a build"}`, body: what, link: `/designer?job=${jobId}`, kind: "designer_samples" });
  if (!mailConfigured()) return 0;
  const origin = process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
  let sent = 0;
  for (const d of ds) {
    if (!d.email || !d.portalToken) continue;
    const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
    try {
      await sendEmail({ to: d.email, subject: `${heading}: ${job?.title ?? "your build"}`, html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px"><p>Hi ${esc(d.name.split(/\s+/)[0])},</p><p>${esc(what)}</p><p><a href="${origin}/designer-link/${d.portalToken}" style="display:inline-block;background:#1a1d21;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">${kind === "pieces" ? "Look at the pieces" : "Look at the samples"}</a></p><p style="color:#5f626a;font-size:12px">The Workshop Stoke · this link is just for you.</p></div>` });
      sent++;
    } catch (e) { console.error("[samples] email", e instanceof Error ? e.message : e); }
  }
  return sent;
}

/**
 * Welcome a designer added to a build (2 Dec 2026): one email with their private link to the
 * build's designer portal and, if they don't have a Hub login yet, an invite to set one up (a
 * designer login shows every build they're the designer on). Once per designer per build; a Hub
 * notification too if they already have a login. Returns what happened.
 */
export async function welcomeDesigner(contactId: number): Promise<{ invited: boolean; emailed: boolean } | null> {
  const c = await prisma.jobContact.findUnique({ where: { id: contactId }, select: { id: true, jobId: true, name: true, email: true, role: true, portalToken: true, welcomedAt: true, job: { select: { title: true, forProduction: { select: { name: true } }, entity: { select: { name: true } } } } } });
  if (!c || !c.email || c.welcomedAt || !DESIGNER_ROLES.includes(c.role)) return null;
  // Claim it first, so a quick second save can't send it twice
  const claimed = await prisma.jobContact.updateMany({ where: { id: c.id, welcomedAt: null }, data: { welcomedAt: new Date() } });
  if (!claimed.count) return null;
  const email = c.email.toLowerCase();
  const token = c.portalToken ?? (await prisma.jobContact.update({ where: { id: c.id }, data: { portalToken: newPortalToken() }, select: { portalToken: true } })).portalToken!;
  const account = await prisma.user.findFirst({ where: { email }, select: { id: true, deactivatedAt: true } });
  const user = account && !account.deactivatedAt ? account : null;
  let invite: string | null = null;
  // No login yet: a designer invite. (An account that was deactivated can't take one, so it just
  // gets the portal link; an open invite for something else, e.g. TWS staff, isn't reused: audit 1 Dec)
  if (!account) {
    const { newInviteToken, inviteExpiry } = await import("@/lib/invites");
    const open = await prisma.userInvite.findFirst({ where: { email, role: "client", clientId: null, usedAt: null, expiresAt: { gt: new Date() } }, select: { token: true } });
    invite = open?.token ?? (await prisma.userInvite.create({ data: { token: newInviteToken(), email, name: c.name, role: "client", expiresAt: inviteExpiry() }, select: { token: true } })).token;
  }
  const workshop = c.job.entity?.name ?? "The Workshop Stoke";
  const show = c.job.forProduction?.name;
  if (user) await notify([user.id], { title: `You're the designer on ${c.job.title}`, body: `${workshop} added you. Open it under Designer portal.`, link: `/designer?job=${c.jobId}`, kind: "designer_added" });
  if (!mailConfigured()) return { invited: !!invite, emailed: false };
  const origin = process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
  const esc = (x: string) => x.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
  const btn = (href: string, label: string, dark: boolean) => `<a href="${href}" style="display:inline-block;background:${dark ? "#1a1d21" : "#ffffff"};color:${dark ? "#fff" : "#1a1d21"};border:2px solid #1a1d21;padding:12px 20px;text-decoration:none;font-weight:bold;margin:0 8px 8px 0">${label}</a>`;
  try {
    await sendEmail({
      to: email,
      subject: `You're the designer on ${c.job.title}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
<p>Hi ${esc(c.name.split(/\s+/)[0])},</p>
<p>${esc(workshop)} has added you as the ${c.role === "assistant_designer" ? "assistant designer" : "designer"} on <strong>${esc(c.job.title)}</strong>${show ? ` for ${esc(show)}` : ""}.</p>
<p>Your designer portal is where you'll see scenic samples and finished pieces to approve, and give the workshop your notes. We'll email you whenever something's ready for you.</p>
<p>${btn(`${origin}/designer-link/${token}`, "Open your designer portal", true)}${invite ? btn(`${origin}/invite/${invite}`, "Set up your login", false) : ""}</p>
<p style="color:#5f626a;font-size:13px">${invite ? "The portal link works straight away without a login. Set up a login (the invite lasts 7 days) to see every build you're the designer on in one place." : "You already have a Hub login: sign in and open Designer portal to see every build you're the designer on."}</p>
<p style="color:#5f626a;font-size:12px">${esc(workshop)} · this link is just for you.</p></div>`,
    });
    return { invited: !!invite, emailed: true };
  } catch (e) { console.error("[designer welcome] email", e instanceof Error ? e.message : e); return { invited: !!invite, emailed: false }; }
}

/** Tell the workshop (its managers and whoever made the sample) what the designer said. */
export async function tellWorkshop(jobId: number, sampleCreatedBy: number | null, title: string, body: string | null) {
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { entityId: true, entity: { select: { slug: true } } } });
  if (!job?.entityId) return;
  await notify([sampleCreatedBy, ...(await workshopManagers(job.entityId))], { title, body, link: job.entity?.slug ? `/spaces/${job.entity.slug}/jobs/${jobId}/stage/sampling` : null, kind: "designer_answered" });
}

/** Why the Scenic Sampling stage can't be completed yet, or null. */
export async function samplingCompleteCheck(jobId: number) {
  return samplingCompleteBlock(await prisma.buildSample.findMany({ where: { jobId }, select: { status: true } }));
}

/**
 * The designer answers a round: approve an image (it becomes the piece's approved sample), ask for
 * the next round with feedback, or at the last round ask for more rounds.
 */
export async function answerSample(jobId: number, sampleId: number, b: Record<string, unknown>, byName: string): Promise<{ ok: true } | { error: string; status: number }> {
  const s = await prisma.buildSample.findUnique({ where: { id: sampleId }, select: { id: true, jobId: true, name: true, status: true, round: true, maxRounds: true, createdById: true, images: { select: { id: true, round: true } } } });
  if (!s || s.jobId !== jobId) return { error: "Not found", status: 404 };
  const feedback = typeof b.feedback === "string" && b.feedback.trim() ? b.feedback.trim().slice(0, 3000) : null;
  const chosen = Number(b.chosenImageId);
  const chosenInRound = Number.isInteger(chosen) && s.images.some(i => i.id === chosen && i.round === s.round);
  const why = answerBlock(s, b.outcome, chosenInRound, feedback);
  if (why) return { error: why, status: s.status !== "with_designer" ? 409 : 400 };
  const outcome = b.outcome as "approve" | "next" | "more";
  const next = afterAnswer(s, outcome);
  const now = new Date();
  await prisma.sampleRound.update({ where: { sampleId_round: { sampleId: s.id, round: s.round } }, data: { respondedAt: now, respondedBy: byName.slice(0, 120), outcome, chosenImageId: chosenInRound ? chosen : null, feedback } });
  await prisma.buildSample.update({ where: { id: s.id }, data: { status: next.status, round: next.round, ...(outcome === "approve" ? { approvedImageId: chosen, approvedAt: now, approvedBy: byName.slice(0, 120) } : {}) } });
  const said = outcome === "approve" ? "approved" : outcome === "next" ? "asked for another round of" : "asked for more rounds of";
  await tellWorkshop(jobId, s.createdById, `${byName} ${said} the ${s.name} sample`, feedback);
  return { ok: true };
}

/** A build, for PSG staff who can open its workshop space. */
export async function jobForStaff(id: string) {
  const job = /^\d+$/.test(id) ? await prisma.job.findUnique({ where: { id: Number(id) }, select: { id: true, entityId: true } }) : null;
  if (!job?.entityId) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const who = await staffForWorkshop(job.entityId);
  if ("error" in who) return who;
  return { job: { id: job.id, entityId: job.entityId }, who };
}

/**
 * Who may work on a build's samples (1 Dec 2026): PSG staff who can open the workshop, and staff
 * logins booked on the build in Scenic (so the scenic team can add samples, recipes and methods,
 * upload images and send rounds). Allowing extra rounds (a charge) and deleting stay with PSG staff.
 */
export async function jobForSampler(id: string) {
  const job = /^\d+$/.test(id) ? await prisma.job.findUnique({ where: { id: Number(id) }, select: { id: true, entityId: true } }) : null;
  if (!job?.entityId) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const { workerFor } = await import("@/lib/pieceServer");
  const w = await workerFor(job.id);
  if ("error" in w) return w;
  if (!w.staff) {
    const scenic = w.email ? await prisma.buildStaff.count({ where: { jobId: job.id, department: "scenic", profile: { email: w.email, archived: false } } }) : 0;
    if (!scenic) return { error: NextResponse.json({ error: "The build's scenic team and PSG staff work on its samples" }, { status: 403 }) };
  }
  return { job: { id: job.id, entityId: job.entityId }, who: { userId: w.userId }, staff: w.staff };
}

/** The samples view for whoever's asking: staff logins don't get the designer's private links or emails. */
export async function samplesFor(jobId: number, staff: boolean) {
  const d = await staffSamples(jobId);
  return staff ? { ...d, staff: true } : { ...d, staff: false, designers: d.designers.map(x => ({ ...x, email: x.email ? "on file" : null, link: null })) };
}

