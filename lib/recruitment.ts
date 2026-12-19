// Recruitment (build plan, 10 Dec 2026), stage 1 on the server: who may use it, the two companies,
// jobs, the director's approval before posting, advert templates and the overview. Hub staff only;
// someone limited to some companies sees only the recruiting companies linked to those.
import { auth } from "@/auth";
// Each job's private preview link on the careers website (19 Dec 2026)
import { previewUrl } from "@/lib/recruitmentPreview";
import { canUseRecruitment } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { companyLimit } from "@/lib/companyScope";
import { notify } from "@/lib/clientPortal";
import {
  DEFAULT_STAGES, PRIORITIES, canApprove, defaultApplyForm, isOpenJob, isRecCode, jobSlug, jobState, parseApplyForm, parseIds, readyToAsk, sourceLabel, visibilityError,
  type RecCode,
} from "@/lib/recruitmentCore";
import { pingCareersSites } from "@/lib/recruitmentCareers";

export type RecMe = { userId: number; role: string; limit: number[] | null };

/** The signed-in staff member, or an HTTP status to answer with. */
export async function recMe(): Promise<RecMe | { status: 401 | 403 }> {
  const session = await auth();
  const user = session?.user as { id?: string; role?: string } | undefined;
  if (!user?.id) return { status: 401 };
  const role = user.role ?? "member";
  if (role !== "admin" && role !== "member") return { status: 403 };
  const userId = Number(user.id);
  // The Recruitment tick in Admin › Users (15 Dec 2026)
  if (role !== "admin") {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { permissions: true } });
    if (!canUseRecruitment(role, u?.permissions)) return { status: 403 };
  }
  return { userId, role, limit: role === "admin" ? null : await companyLimit(userId) };
}

type CompanyRow = { id: number; code: string; name: string; entityId: number | null; approverIds: string | null };

/** The recruiting companies this person may see (someone limited sees only those linked to their companies). */
export async function myCompanies(me: RecMe): Promise<CompanyRow[]> {
  const all = await prisma.recCompany.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, code: true, name: true, entityId: true, approverIds: true } });
  return me.limit === null ? all : all.filter(c => c.entityId != null && me.limit!.includes(c.entityId));
}

const staffUsers = () => prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } });

async function names(ids: (number | null | undefined)[]): Promise<Map<number, string>> {
  const want = [...new Set(ids.filter((n): n is number => typeof n === "number"))];
  if (!want.length) return new Map();
  return new Map((await prisma.user.findMany({ where: { id: { in: want } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

// ── Overview ──────────────────────────────────────────────────────────────────────────────────

export async function recOverview(me: RecMe, code: string | null) {
  const companies = await myCompanies(me);
  const shown = code ? companies.filter(c => c.code === code) : companies;
  const jobs = await prisma.recJob.findMany({
    where: { companyId: { in: shown.map(c => c.id) } },
    orderBy: [{ closingDate: "asc" }, { id: "asc" }],
    select: { id: true, title: true, companyId: true, status: true, approval: true, visibility: true, closingDate: true, fillBy: true, priority: true, askedById: true, hiringManagerId: true, createdById: true, numberToHire: true, updatedAt: true },
  });
  const byId = new Map(companies.map(c => [c.id, c]));
  const current = jobs.filter(j => j.status === "open");
  const pending = current.filter(j => j.approval === "pending");
  const needs: { kind: string; text: string; href: string }[] = [];
  for (const j of pending) {
    const c = byId.get(j.companyId)!;
    if (canApprove(me, parseIds(c.approverIds))) needs.push({ kind: "approve_job", text: `Approve a new job: ${j.title} (${c.code})`, href: `/recruitment/jobs/${j.id}` });
  }
  for (const j of current.filter(j => j.approval === "sent_back" && (j.askedById === me.userId || j.createdById === me.userId || j.hiringManagerId === me.userId))) {
    needs.push({ kind: "sent_back", text: `${j.title} was sent back: change it and ask again`, href: `/recruitment/jobs/${j.id}` });
  }
  const now = new Date();
  const soon = new Date(now.getTime() + 14 * 86400e3);
  for (const j of current.filter(j => isOpenJob(j) && j.closingDate && j.closingDate < now)) {
    if (j.hiringManagerId === me.userId || j.createdById === me.userId) needs.push({ kind: "closing", text: `${j.title} is past its closing date: close it or move the date`, href: `/recruitment/jobs/${j.id}` });
  }
  return {
    company: code,
    companies: companies.map(c => ({ code: c.code, name: c.name })),
    counts: {
      open: current.filter(isOpenJob).length,
      live: current.filter(j => isOpenJob(j) && j.visibility === "published").length,
      waiting: pending.length,
      drafts: current.filter(j => j.approval !== "pending" && !isOpenJob(j)).length,
      closingSoon: current.filter(j => isOpenJob(j) && j.closingDate && j.closingDate >= now && j.closingDate <= soon).length,
      toHire: current.reduce((a, j) => a + j.numberToHire, 0),
    },
    needs,
    jobs: current.map(j => ({
      id: j.id, title: j.title, company: byId.get(j.companyId)?.name ?? "", code: byId.get(j.companyId)?.code ?? "",
      state: jobState(j, now), closingDate: iso(j.closingDate), priority: j.priority, numberToHire: j.numberToHire,
    })),
    stages: DEFAULT_STAGES.map(s => s.label),
  };
}
export type RecOverview = Awaited<ReturnType<typeof recOverview>>;

// ── Jobs ──────────────────────────────────────────────────────────────────────────────────────

export async function listJobs(me: RecMe, code: string | null, show: "current" | "all") {
  const companies = await myCompanies(me);
  const shown = code ? companies.filter(c => c.code === code) : companies;
  const jobs = await prisma.recJob.findMany({
    where: { companyId: { in: shown.map(c => c.id) }, ...(show === "current" ? { status: "open" } : {}) },
    orderBy: [{ status: "asc" }, { closingDate: "asc" }, { id: "desc" }],
    select: { id: true, title: true, companyId: true, team: true, location: true, status: true, approval: true, visibility: true, closingDate: true, hiringManagerId: true, priority: true, numberToHire: true },
  });
  const who = await names(jobs.map(j => j.hiringManagerId));
  const byId = new Map(companies.map(c => [c.id, c]));
  return {
    company: code,
    companies: companies.map(c => ({ code: c.code, name: c.name })),
    jobs: jobs.map(j => ({
      id: j.id, title: j.title, company: byId.get(j.companyId)?.name ?? "", code: byId.get(j.companyId)?.code ?? "", team: j.team, location: j.location,
      state: jobState(j), status: j.status, closingDate: iso(j.closingDate), hiringManager: j.hiringManagerId ? who.get(j.hiringManagerId) ?? null : null,
      priority: j.priority, numberToHire: j.numberToHire,
    })),
  };
}

export async function getJob(me: RecMe, id: number) {
  const companies = await myCompanies(me);
  const j = await prisma.recJob.findUnique({ where: { id }, include: { events: { orderBy: { at: "desc" }, take: 50 }, applicants: { orderBy: { createdAt: "desc" }, select: { id: true, name: true, email: true, source: true, stage: true, status: true, consent: true, createdAt: true, files: { select: { id: true, kind: true, name: true } } } } } });
  if (!j || !companies.some(c => c.id === j.companyId)) return null;
  const c = companies.find(c => c.id === j.companyId)!;
  const approvers = parseIds(c.approverIds);
  const who = await names([j.hiringManagerId, j.askedById, j.decidedById, ...j.events.map(e => e.userId), ...approvers]);
  return {
    id: j.id, slug: j.slug, code: c.code, company: c.name, previewUrl: previewUrl(j.id, c.code), title: j.title, team: j.team, location: j.location, employmentType: j.employmentType,
    salary: j.salary, hours: j.hours, hiringManagerId: j.hiringManagerId, fillBy: iso(j.fillBy), numberToHire: j.numberToHire, priority: j.priority,
    closingDate: iso(j.closingDate), advert: j.advert, budgeted: j.budgeted, visibility: j.visibility, approval: j.approval, status: j.status,
    approvalNote: j.approvalNote, askedBy: j.askedById ? who.get(j.askedById) ?? null : null, askedAt: iso(j.askedAt),
    decidedBy: j.decidedById ? who.get(j.decidedById) ?? null : null, decidedAt: iso(j.decidedAt), state: jobState(j),
    approvers: approvers.map(id => who.get(id)).filter(Boolean) as string[],
    canApprove: canApprove(me, approvers), missing: readyToAsk(j),
    events: j.events.map(e => ({ at: e.at.toISOString(), who: e.userId ? who.get(e.userId) ?? null : null, text: e.text })),
    applyForm: parseApplyForm(j.applyForm, c.code), postedAt: iso(j.postedAt),
    applicants: j.applicants.map(a => ({ id: a.id, name: a.name, email: a.email, source: sourceLabel(a.source), stage: a.stage, status: a.status, consent: a.consent, at: a.createdAt.toISOString(), files: a.files })),
  };
}
export type RecJobFull = NonNullable<Awaited<ReturnType<typeof getJob>>>;

/** What the job form needs: the companies, staff to pick from and the advert templates. */
export async function jobFormData(me: RecMe) {
  const companies = await myCompanies(me);
  const [users, templates] = await Promise.all([
    staffUsers(),
    prisma.recAdvertTemplate.findMany({ where: { OR: [{ companyId: null }, { companyId: { in: companies.map(c => c.id) } }] }, orderBy: { name: "asc" }, select: { id: true, name: true, body: true, companyId: true } }),
  ]);
  const code = new Map(companies.map(c => [c.id, c.code]));
  return {
    companies: companies.map(c => ({ code: c.code, name: c.name })),
    users,
    templates: templates.map(t => ({ id: t.id, name: t.name, body: t.body, code: t.companyId ? code.get(t.companyId) ?? null : null })),
  };
}
export type RecJobFormData = Awaited<ReturnType<typeof jobFormData>>;

const text = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const date = (v: unknown) => {
  if (v == null || v === "") return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/** The fields a job form sends, checked. undefined = not sent. */
async function jobFields(body: Record<string, unknown>): Promise<{ data: Record<string, unknown> } | { error: string }> {
  const data: Record<string, unknown> = {};
  if ("title" in body) { const t = text(body.title, 120); if (!t) return { error: "Give the job a title" }; data.title = t; }
  for (const k of ["team", "location", "employmentType", "salary", "hours"] as const) if (k in body) data[k] = text(body[k]);
  if ("advert" in body) data.advert = text(body.advert, 20000);
  for (const k of ["fillBy", "closingDate"] as const) if (k in body) { const d = date(body[k]); if (d === undefined) return { error: "A date isn't right" }; data[k] = d; }
  if ("numberToHire" in body) { const n = Number(body.numberToHire); if (!Number.isInteger(n) || n < 1 || n > 99) return { error: "Number to hire is 1 or more" }; data.numberToHire = n; }
  if ("priority" in body) { if (!(PRIORITIES as readonly unknown[]).includes(body.priority)) return { error: "Pick a priority" }; data.priority = body.priority; }
  if ("budgeted" in body) data.budgeted = body.budgeted == null ? null : !!body.budgeted;
  if ("hiringManagerId" in body) {
    if (body.hiringManagerId == null || body.hiringManagerId === "") data.hiringManagerId = null;
    else {
      const id = Number(body.hiringManagerId);
      const u = await prisma.user.findFirst({ where: { id, deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true } });
      if (!u) return { error: "The hiring manager must be a Hub staff member" };
      data.hiringManagerId = id;
    }
  }
  return { data };
}

export async function createJob(me: RecMe, body: Record<string, unknown>) {
  const companies = await myCompanies(me);
  const c = companies.find(c => c.code === body.company);
  if (!isRecCode(body.company) || !c) return { error: "Pick the company", status: 400 as const };
  const f = await jobFields({ ...body, title: body.title ?? "" });
  if ("error" in f) return { error: f.error, status: 400 as const };
  const taken = new Set((await prisma.recJob.findMany({ select: { slug: true } })).map(j => j.slug));
  const slug = jobSlug(String(f.data.title), c.code, s => taken.has(s));
  const job = await prisma.recJob.create({
    data: { ...(f.data as { title: string }), companyId: c.id, slug, createdById: me.userId, applyForm: JSON.stringify(defaultApplyForm(c.code)), hiringManagerId: (f.data.hiringManagerId as number | null | undefined) ?? me.userId, events: { create: { userId: me.userId, text: "Job written (draft)" } } },
    select: { id: true },
  });
  return { id: job.id };
}

export async function updateJob(me: RecMe, id: number, body: Record<string, unknown>) {
  const j = await getJob(me, id);
  if (!j) return { error: "Not found", status: 404 as const };
  const f = await jobFields(body);
  if ("error" in f) return { error: f.error, status: 400 as const };
  const data = f.data;
  const log: string[] = [];
  if ("visibility" in body && body.visibility !== j.visibility) {
    const err = visibilityError(String(body.visibility), j.approval);
    if (err) return { error: err, status: 400 as const };
    if (body.visibility !== "draft" && j.status !== "open") return { error: "Reopen the job first", status: 400 as const };
    data.visibility = body.visibility;
    log.push(`Visibility: ${String(body.visibility)}`);
  }
  if ("applyForm" in body) {
    const form = parseApplyForm(JSON.stringify(body.applyForm ?? {}), j.code);
    data.applyForm = JSON.stringify(form);
    log.push("Apply form changed");
  }
  if (data.visibility === "published" && !j.postedAt) data.postedAt = new Date();
  if ("status" in body && body.status !== j.status) {
    if (!["open", "filled", "closed"].includes(String(body.status))) return { error: "Pick open, filled or closed", status: 400 as const };
    data.status = body.status;
    data.closedAt = body.status === "open" ? null : new Date();
    if (body.status !== "open") data.visibility = "draft";
    log.push(body.status === "open" ? "Reopened" : body.status === "filled" ? "Marked filled" : "Closed");
  }
  if ("company" in body && body.company !== j.code) {
    const c = (await myCompanies(me)).find(c => c.code === body.company);
    if (!c) return { error: "Pick the company", status: 400 as const };
    if (j.approval === "approved" || j.approval === "pending") return { error: "Send the job back to draft before moving it to another company", status: 400 as const };
    data.companyId = c.id;
    log.push(`Moved to ${c.name}`);
  }
  const changed = Object.keys(f.data).filter(k => !["visibility", "status", "closedAt", "companyId", "applyForm", "postedAt"].includes(k));
  if (changed.length) log.push("Details changed");
  await prisma.recJob.update({ where: { id }, data: { ...data, ...(log.length ? { events: { create: log.map(t => ({ userId: me.userId, text: t })) } } : {}) } });
  if (j.visibility === "published" || data.visibility === "published") pingCareersSites();
  return { ok: true };
}

/** Ask for approval, approve and post, or send back (with a note). */
export async function jobApproval(me: RecMe, id: number, action: string, note: string | null, postAs: string | null) {
  const j = await getJob(me, id);
  if (!j) return { error: "Not found", status: 404 as const };
  const c = (await myCompanies(me)).find(c => c.code === j.code)!;
  const approvers = parseIds(c.approverIds);
  if (action === "ask") {
    if (j.approval === "pending") return { error: "It's already waiting for approval", status: 400 as const };
    if (j.approval === "approved") return { error: "It's already approved", status: 400 as const };
    if (j.status !== "open") return { error: "Reopen the job first", status: 400 as const };
    if (j.missing.length) return { error: `Add ${j.missing.join(", ")} first`, status: 400 as const };
    await prisma.recJob.update({ where: { id }, data: { approval: "pending", askedById: me.userId, askedAt: new Date(), decidedById: null, decidedAt: null, approvalNote: null, events: { create: { userId: me.userId, text: "Sent for approval" } } } });
    const to = approvers.length ? approvers : (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })).map(u => u.id);
    await notify(to.filter(u => u !== me.userId), { kind: "rec_approval", title: `Approve a new job: ${j.title} (${j.code})`, body: null, link: `/recruitment/jobs/${id}` }).catch(() => null);
    return { ok: true };
  }
  if (action === "approve" || action === "send_back") {
    if (j.approval !== "pending") return { error: "It isn't waiting for approval", status: 400 as const };
    if (!canApprove(me, approvers)) return { error: approvers.length ? `Only ${j.approvers.join(" or ")} can approve ${j.company} jobs` : "Only an admin can approve until approvers are named in Recruitment settings", status: 403 as const };
    if (action === "send_back" && !note) return { error: "Say what needs changing", status: 400 as const };
    const visibility = action === "approve" ? (postAs === "internal" ? "internal" : postAs === "draft" ? "draft" : "published") : j.visibility;
    await prisma.recJob.update({
      where: { id },
      data: {
        approval: action === "approve" ? "approved" : "sent_back", decidedById: me.userId, decidedAt: new Date(), approvalNote: note, visibility,
        ...(visibility === "published" && !j.postedAt ? { postedAt: new Date() } : {}),
        events: { create: { userId: me.userId, text: action === "approve" ? `Approved${visibility === "draft" ? " (kept as a draft)" : visibility === "internal" ? " and posted inside the Hub" : " and published"}${note ? `: ${note}` : ""}` : `Sent back: ${note}` } },
      },
    });
    const raw = await prisma.recJob.findUnique({ where: { id }, select: { askedById: true, hiringManagerId: true } });
    await notify([raw?.askedById, raw?.hiringManagerId].filter((u): u is number => !!u && u !== me.userId), { kind: "rec_approval", title: action === "approve" ? `${j.title} is approved` : `${j.title} was sent back`, body: note, link: `/recruitment/jobs/${id}` }).catch(() => null);
    if (visibility === "published") pingCareersSites();
    return { ok: true };
  }
  if (action === "withdraw") {
    if (j.approval !== "pending" && j.approval !== "approved") return { error: "Nothing to withdraw", status: 400 as const };
    await prisma.recJob.update({ where: { id }, data: { approval: "none", visibility: "draft", events: { create: { userId: me.userId, text: j.approval === "approved" ? "Back to draft (approval to ask again)" : "Approval request withdrawn" } } } });
    if (j.visibility === "published") pingCareersSites();
    return { ok: true };
  }
  return { error: "Unknown action", status: 400 as const };
}

export async function deleteJob(me: RecMe, id: number) {
  const j = await getJob(me, id);
  if (!j) return { error: "Not found", status: 404 as const };
  // An approved job that's still open is closed first; closed with no applicants left, it can go (14 Dec)
  if (j.approval === "approved" && j.status === "open") return { error: "An approved job can be closed, not deleted", status: 400 as const };
  if (j.applicants.length) return { error: "This job has applicants: close it instead", status: 400 as const };
  await prisma.recJob.delete({ where: { id } });
  return { ok: true };
}

// ── Settings: company links, approvers, advert templates ───────────────────────────────────────

export async function recSettings(me: RecMe) {
  const companies = await prisma.recCompany.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  const [users, entities, templates] = await Promise.all([
    staffUsers(),
    me.role === "admin" ? prisma.entity.findMany({ where: { archived: false }, select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }) : Promise.resolve(null),
    prisma.recAdvertTemplate.findMany({ orderBy: { name: "asc" } }),
  ]);
  const visible = new Set((await myCompanies(me)).map(c => c.id));
  const uname = new Map(users.map(u => [u.id, u.name]));
  return {
    admin: me.role === "admin",
    companies: companies.filter(c => me.role === "admin" || visible.has(c.id)).map(c => ({
      id: c.id, code: c.code as RecCode, name: c.name, entityId: c.entityId, approverIds: parseIds(c.approverIds),
      approvers: parseIds(c.approverIds).map(id => uname.get(id) ?? `User ${id}`),
    })),
    users, entities,
    templates: templates.map(t => ({ id: t.id, name: t.name, body: t.body, code: companies.find(c => c.id === t.companyId)?.code ?? null })),
  };
}
export type RecSettings = Awaited<ReturnType<typeof recSettings>>;

export async function saveCompanies(me: RecMe, list: unknown) {
  if (me.role !== "admin") return { error: "Only admins change approvers", status: 403 as const };
  if (!Array.isArray(list)) return { error: "Nothing to save", status: 400 as const };
  const companies = await prisma.recCompany.findMany({ select: { id: true } });
  const staff = new Set((await staffUsers()).map(u => u.id));
  const entities = new Set((await prisma.entity.findMany({ where: { archived: false }, select: { id: true } })).map(e => e.id));
  const ops = [];
  for (const raw of list as { id?: unknown; entityId?: unknown; approverIds?: unknown }[]) {
    const id = Number(raw?.id);
    if (!companies.some(c => c.id === id)) return { error: "Unknown company", status: 400 as const };
    const entityId = raw.entityId == null || raw.entityId === "" ? null : Number(raw.entityId);
    if (entityId !== null && !entities.has(entityId)) return { error: "Unknown Hub company", status: 400 as const };
    const ids = parseIds(JSON.stringify(Array.isArray(raw.approverIds) ? raw.approverIds : []));
    if (ids.some(u => !staff.has(u))) return { error: "Approvers must be Hub staff", status: 400 as const };
    ops.push(prisma.recCompany.update({ where: { id }, data: { entityId, approverIds: JSON.stringify(ids) } }));
  }
  await prisma.$transaction(ops);
  return { ok: true };
}

export async function saveTemplate(me: RecMe, id: number | null, body: Record<string, unknown>) {
  const name = text(body.name, 80), tb = text(body.body, 20000);
  if (!name || !tb) return { error: "A template needs a name and the advert text", status: 400 as const };
  let companyId: number | null = null;
  if (body.company != null && body.company !== "") {
    const c = (await myCompanies(me)).find(c => c.code === body.company);
    if (!c) return { error: "Pick the company", status: 400 as const };
    companyId = c.id;
  }
  if (id) {
    const t = await prisma.recAdvertTemplate.findUnique({ where: { id } });
    if (!t) return { error: "Not found", status: 404 as const };
    await prisma.recAdvertTemplate.update({ where: { id }, data: { name, body: tb, companyId } });
    return { id };
  }
  const t = await prisma.recAdvertTemplate.create({ data: { name, body: tb, companyId }, select: { id: true } });
  return { id: t.id };
}
