// Recruitment stage 6: the one-off move from Sage HR Recruitment (board 9 of the build plan).
// 1. "Check": reads Sage through its API (GET only: nothing in Sage is changed) into a snapshot, or
//    takes a snapshot file uploaded by hand. Nothing moves yet; the page shows what would.
// 2. Each job gets a company (all sit under PSG in Sage; TWS jobs are moved to The Workshop Stoke).
// 3. "Import" moves, once: open jobs with all their applicants, and from closed jobs only people who
//    agreed to "any position" (talent pool). Closed "this job only" applicants are left in Sage.
// Toby's answer 10 Dec 2026: "Open jobs + talent pool". Sage keys: SAGE_HR_SUBDOMAIN + SAGE_HR_API_KEY.
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { addMonths, defaultApplyForm, jobSlug, sageConsent, sageGuessCompany, sageStage, type StageKey } from "@/lib/recruitmentCore";
import { getKeep } from "@/lib/recruitmentPool";
import type { RecMe } from "@/lib/recruitment";

type Err = { error: string; status: number };
const err = (error: string, status = 400): Err => ({ error, status });

export type SageFile = { name: string; mime: string; url?: string | null; data?: string | null };
export type SageJob = { sageId: string; title: string; open: boolean; team: string | null; location: string | null; employmentType: string | null; advert: string | null; createdAt: string | null; closedAt: string | null; company: "PSG" | "TWS" };
export type SageApplicant = {
  sageId: string; jobSageId: string; name: string; email: string; phone: string | null; stage: StageKey; disqualified: boolean; hired: boolean;
  source: string | null; consent: "any" | "job"; appliedAt: string | null;
  comments: { at: string | null; by: string | null; text: string }[]; log: { at: string | null; text: string }[]; files: SageFile[];
};
export type SageSnapshot = { jobs: SageJob[]; applicants: SageApplicant[]; readAt: string; from: "api" | "file" };

const s = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const sn = (v: unknown, max = 500) => s(v, max) || null;
const date = (v: unknown) => {
  const t = typeof v === "string" || typeof v === "number" ? new Date(v) : null;
  return t && !Number.isNaN(t.getTime()) ? t.toISOString() : null;
};
const pick = (o: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k];
  return null;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const nameOf = (v: unknown) => (typeof v === "string" ? v : s(pick(obj(v), "name", "title", "label")));

/** Turn one Sage position (API or file) into ours. Field names vary, so several are tried. */
export function mapSageJob(raw: unknown): SageJob | null {
  const o = obj(raw);
  const id = s(pick(o, "id", "sageId"));
  const title = s(pick(o, "title", "name", "position"), 200);
  if (!id || !title) return null;
  const st = s(pick(o, "status", "state")).toLowerCase();
  const open = typeof o.open === "boolean" ? o.open : !(/clos|fill|archiv|inactive|draft/.test(st)) && !o.closed_at && !o.closedAt;
  const team = sn(nameOf(pick(o, "department", "team")), 120);
  return {
    sageId: id, title, open, team, location: sn(nameOf(pick(o, "location", "office", "city")), 120), employmentType: sn(nameOf(pick(o, "employment_type", "employmentType", "type")), 80),
    advert: sn(pick(o, "description", "advert", "details"), 20000), createdAt: date(pick(o, "created_at", "createdAt", "published_at")), closedAt: date(pick(o, "closed_at", "closedAt")),
    company: o.company === "TWS" || o.company === "PSG" ? o.company : sageGuessCompany(title, team),
  };
}

/** Turn one Sage applicant into ours. */
export function mapSageApplicant(raw: unknown, jobSageId: string): SageApplicant | null {
  const o = obj(raw);
  const id = s(pick(o, "id", "sageId"));
  const first = s(pick(o, "first_name", "firstName")), last = s(pick(o, "last_name", "lastName"));
  const name = s(pick(o, "full_name", "name"), 200) || `${first} ${last}`.trim();
  const email = s(pick(o, "email"), 200).toLowerCase();
  if (!id || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const stageName = nameOf(pick(o, "stage", "pipeline_stage", "status"));
  const status = s(pick(o, "status", "state")).toLowerCase();
  const stage = sageStage(stageName);
  return {
    sageId: id, jobSageId: s(pick(o, "jobSageId", "position_id")) || jobSageId, name, email, phone: sn(pick(o, "phone", "phone_number", "mobile"), 40),
    stage, disqualified: o.disqualified === true || /disqual|reject|declin/.test(`${status} ${stageName.toLowerCase()}`), hired: stage === "hired",
    source: sn(nameOf(pick(o, "source", "applicant_source")), 80), consent: sageConsent(pick(o, "consent", "gdpr_consent", "consent_type", "talent_pool")),
    appliedAt: date(pick(o, "applied_at", "created_at", "appliedAt", "createdAt")),
    comments: arr(pick(o, "comments", "notes")).map(c => (typeof c === "string" ? { at: null, by: null, text: c } : { at: date(pick(obj(c), "created_at", "at", "date")), by: sn(nameOf(pick(obj(c), "author", "by", "user")), 120), text: s(pick(obj(c), "text", "body", "comment", "note"), 5000) })).filter(c => c.text),
    log: arr(pick(o, "actions", "log", "history")).map(a => ({ at: date(pick(obj(a), "created_at", "at", "date")), text: s(pick(obj(a), "text", "description", "action", "type"), 500) })).filter(a => a.text),
    files: arr(pick(o, "files", "attachments", "documents", "cv")).map(f => {
      const x = typeof f === "string" ? { url: f } : obj(f);
      return { name: s(pick(x, "name", "file_name", "filename"), 200) || "CV", mime: s(pick(x, "mime", "content_type", "type"), 100) || "application/octet-stream", url: sn(pick(x, "url", "download_url"), 1000), data: typeof x.data === "string" ? x.data : null };
    }).filter(f => f.url || f.data),
  };
}

// ── Reading Sage (GET only) ──────────────────────────────────────────────────────────────

const sageBase = () => (process.env.SAGE_HR_SUBDOMAIN ? `https://${process.env.SAGE_HR_SUBDOMAIN.replace(/[^a-z0-9-]/gi, "")}.sage.hr/api` : null);
export const sageReady = () => !!(sageBase() && process.env.SAGE_HR_API_KEY);

async function sageGet(path: string): Promise<unknown> {
  const r = await fetch(`${sageBase()}${path}`, { headers: { "X-Auth-Token": process.env.SAGE_HR_API_KEY ?? "", Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Sage said ${r.status} for ${path.split("?")[0]}`);
  return r.json();
}
async function sageAll(path: string): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let page = 1; page <= 50; page++) {
    const body = obj(await sageGet(`${path}${path.includes("?") ? "&" : "?"}page=${page}`));
    const data = arr(body.data);
    out.push(...data);
    const meta = obj(body.meta);
    const total = Number(meta.total_pages ?? meta.totalPages ?? 1);
    if (!data.length || page >= total) break;
  }
  return out;
}

export async function readSage(): Promise<SageSnapshot> {
  const jobs: SageJob[] = [];
  const applicants: SageApplicant[] = [];
  for (const raw of await sageAll("/recruitment/positions")) {
    const j = mapSageJob(raw);
    if (!j) continue;
    jobs.push(j);
    for (const ra of await sageAll(`/recruitment/positions/${encodeURIComponent(j.sageId)}/applicants`)) {
      const id = s(obj(ra).id);
      if (!id) continue;
      const detail = obj(obj(await sageGet(`/recruitment/applicants/${encodeURIComponent(id)}`)).data);
      const actions = await sageAll(`/recruitment/applicants/${encodeURIComponent(id)}/actions`).catch(() => []);
      const a = mapSageApplicant({ ...obj(ra), ...detail, actions: arr(detail.actions).length ? detail.actions : actions }, j.sageId);
      if (a) applicants.push(a);
    }
  }
  return { jobs, applicants, readAt: new Date().toISOString(), from: "api" };
}

/** A snapshot file uploaded by hand: { jobs: [...], applicants: [...] } in Sage's or our shape. */
export function parseSnapshotFile(text: string): SageSnapshot | Err {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return err("That file isn't a snapshot (it should be a .json file)");
  }
  const o = obj(v);
  const jobs = arr(o.jobs ?? o.positions).map(mapSageJob).filter((j): j is SageJob => !!j);
  if (!jobs.length) return err("No jobs found in that file");
  const applicants = arr(o.applicants).map(a => mapSageApplicant(a, s(pick(obj(a), "jobSageId", "position_id")))).filter((a): a is SageApplicant => !!a && jobs.some(j => j.sageId === a.jobSageId));
  return { jobs, applicants, readAt: new Date().toISOString(), from: "file" };
}

// ── What would move ──────────────────────────────────────────────────────────────────────

/** Toby's rule: open jobs with everyone on them; from closed jobs, only the talent pool. Hired people stay in Sage/HR. */
export function plan(snap: SageSnapshot) {
  const open = new Set(snap.jobs.filter(j => j.open).map(j => j.sageId));
  const moving = snap.applicants.filter(a => !a.hired && (open.has(a.jobSageId) || a.consent === "any"));
  const jobIds = new Set([...open, ...moving.map(a => a.jobSageId)]);
  return {
    jobs: snap.jobs.filter(j => jobIds.has(j.sageId)),
    applicants: moving,
    leftBehind: { jobs: snap.jobs.length - jobIds.size, applicants: snap.applicants.length - moving.length },
  };
}

function view(row: { id: number; createdAt: Date; status: string; summary: string | null; importedAt: Date | null; data: string }) {
  const snap = JSON.parse(row.data) as SageSnapshot;
  const p = plan(snap);
  return {
    id: row.id, status: row.status, readAt: snap.readAt, from: snap.from, importedAt: row.importedAt?.toISOString() ?? null, summary: row.summary ? JSON.parse(row.summary) : null,
    totals: { jobs: snap.jobs.length, applicants: snap.applicants.length, files: snap.applicants.reduce((n, a) => n + a.files.length, 0), comments: snap.applicants.reduce((n, a) => n + a.comments.length, 0) },
    jobs: snap.jobs.map(j => ({ sageId: j.sageId, title: j.title, open: j.open, team: j.team, company: j.company, moving: p.jobs.some(x => x.sageId === j.sageId), applicants: snap.applicants.filter(a => a.jobSageId === j.sageId).length, movingApplicants: p.applicants.filter(a => a.jobSageId === j.sageId).length })),
    moving: { jobs: p.jobs.length, applicants: p.applicants.length, talentPool: p.applicants.filter(a => a.consent === "any").length },
    leftBehind: p.leftBehind,
  };
}

export async function sageImportPage(me: RecMe) {
  if (me.role !== "admin") return err("Only admins move data from Sage", 403);
  const last = await prisma.recSageImport.findFirst({ orderBy: { id: "desc" } });
  const done = await prisma.recSageImport.findFirst({ where: { status: "imported" }, orderBy: { id: "desc" } });
  return { ready: sageReady(), last: last ? view(last) : null, done: done ? view(done) : null };
}
export type RecSagePage = Exclude<Awaited<ReturnType<typeof sageImportPage>>, Err>;

export async function checkSage(me: RecMe, file: string | null) {
  if (me.role !== "admin") return err("Only admins move data from Sage", 403);
  if (await prisma.recSageImport.count({ where: { status: "imported" } })) return err("Sage has already been moved across");
  let snap: SageSnapshot | Err;
  if (file !== null) snap = parseSnapshotFile(file);
  else if (!sageReady()) return err("Sage isn't connected yet: add SAGE_HR_SUBDOMAIN and SAGE_HR_API_KEY on the live server, or upload a snapshot file");
  else snap = await readSage().catch((e: Error) => err(`Couldn't read Sage: ${e.message}`, 502));
  if ("error" in snap) return snap;
  await prisma.recSageImport.deleteMany({ where: { status: "checked" } });
  const row = await prisma.recSageImport.create({ data: { byId: me.userId, data: JSON.stringify(snap) } });
  return { ok: true as const, id: row.id };
}

export async function setSageCompany(me: RecMe, id: number, sageId: string, company: string) {
  if (me.role !== "admin") return err("Only admins move data from Sage", 403);
  if (company !== "PSG" && company !== "TWS") return err("Choose PSG or TWS");
  const row = await prisma.recSageImport.findUnique({ where: { id } });
  if (!row || row.status !== "checked") return err("Check Sage again first");
  const snap = JSON.parse(row.data) as SageSnapshot;
  const j = snap.jobs.find(x => x.sageId === sageId);
  if (!j) return err("Not found", 404);
  j.company = company;
  await prisma.recSageImport.update({ where: { id }, data: { data: JSON.stringify(snap) } });
  return { ok: true as const };
}

async function copyFile(f: SageFile): Promise<{ buffer: Buffer } | null> {
  if (f.data) {
    const b = Buffer.from(f.data, "base64");
    return b.length && b.length <= 15 * 1024 * 1024 ? { buffer: b } : null;
  }
  if (!f.url) return null;
  let u: URL;
  try {
    u = new URL(f.url);
  } catch {
    return null;
  }
  // Only Sage's own file addresses (never anywhere a snapshot points)
  if (u.protocol !== "https:" || !/(^|\.)sage\.hr$|(^|\.)sage\.com$/.test(u.hostname)) return null;
  const r = await fetch(u, { headers: { "X-Auth-Token": process.env.SAGE_HR_API_KEY ?? "" }, signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (!r?.ok) return null;
  const b = Buffer.from(await r.arrayBuffer());
  return b.length && b.length <= 15 * 1024 * 1024 ? { buffer: b } : null;
}

const toDate = (v: string | null | undefined, d: Date) => (v ? new Date(v) : d);

/** Move it all across, once. */
export async function runSageImport(me: RecMe, id: number) {
  if (me.role !== "admin") return err("Only admins move data from Sage", 403);
  const claimed = await prisma.recSageImport.updateMany({ where: { id, status: "checked" }, data: { status: "importing" } });
  if (!claimed.count) return err("Check Sage again first (or it has already been moved)");
  const row = (await prisma.recSageImport.findUnique({ where: { id } }))!;
  const snap = JSON.parse(row.data) as SageSnapshot;
  const p = plan(snap);
  const keep = await getKeep();
  const companies = await prisma.recCompany.findMany({ select: { id: true, code: true } });
  const now = new Date();
  const taken = new Set((await prisma.recJob.findMany({ select: { slug: true } })).map(j => j.slug));
  const jobIds = new Map<string, number>();
  const summary = { jobs: 0, applicants: 0, talentPool: 0, files: 0, filesMissed: 0, comments: 0, skipped: 0 };
  try {
    for (const j of p.jobs) {
      const company = companies.find(c => c.code === j.company) ?? companies.find(c => c.code === "PSG")!;
      const existing = await prisma.recJob.findUnique({ where: { sageId: j.sageId }, select: { id: true } });
      if (existing) { jobIds.set(j.sageId, existing.id); continue; }
      const slug = jobSlug(j.title, company.code, x => taken.has(x));
      taken.add(slug);
      const created = toDate(j.createdAt, now);
      const job = await prisma.recJob.create({
        data: {
          companyId: company.id, slug, title: j.title, team: j.team, location: j.location, employmentType: j.employmentType, advert: j.advert, sageId: j.sageId,
          // Open jobs come across as drafts so you check each advert before it goes on the careers pages
          status: j.open ? "open" : "closed", closedAt: j.open ? null : toDate(j.closedAt, now), visibility: "draft", approval: j.open ? "approved" : "none",
          createdAt: created, createdById: me.userId, hiringManagerId: me.userId, applyForm: JSON.stringify(defaultApplyForm(company.code as "PSG" | "TWS")),
          events: { create: { userId: me.userId, text: j.open ? "Moved across from Sage HR (open: check the advert, then publish)" : "Moved across from Sage HR (closed: kept for its talent pool applicants)" } },
        },
      });
      jobIds.set(j.sageId, job.id);
      summary.jobs++;
    }
    for (const a of p.applicants) {
      const jobId = jobIds.get(a.jobSageId);
      if (!jobId || (await prisma.recApplicant.count({ where: { sageId: a.sageId } }))) { summary.skipped++; continue; }
      const applied = toDate(a.appliedAt, now);
      const files = [];
      for (const f of a.files) {
        const got = await copyFile(f);
        if (!got) { summary.filesMissed++; continue; }
        const { key, base64 } = await saveFile("recruitment", f.name, got.buffer, f.mime);
        files.push({ kind: /cv|resume|résumé/i.test(f.name) || f === a.files[0] ? "cv" : "other", name: f.name.slice(0, 200), mime: f.mime, size: got.buffer.length, fileKey: key, fileData: base64 });
        summary.files++;
      }
      const any = a.consent === "any";
      await prisma.recApplicant.create({
        data: {
          jobId, sageId: a.sageId, name: a.name, email: a.email, phone: a.phone, consent: a.consent, consentAt: applied,
          deleteAfter: any ? addMonths(applied, keep.talentPoolMonths) : null, source: "sage", stage: a.stage, stageAt: applied, createdAt: applied,
          status: a.disqualified ? "disqualified" : "active", disqualifiedAt: a.disqualified ? applied : null, disqualifyReason: a.disqualified ? "Disqualified in Sage" : null, addedById: me.userId,
          files: { create: files },
          comments: { create: a.comments.map(c => ({ userId: me.userId!, at: toDate(c.at, applied), text: `${c.by ? `${c.by} (in Sage)` : "In Sage"}: ${c.text}` })) },
          events: {
            create: [
              { at: applied, kind: "applied", toStage: "new", text: `Applied${a.source ? ` (${a.source})` : ""}: in Sage HR` },
              ...a.log.map(l => ({ at: toDate(l.at, applied), kind: "sage", text: `Sage: ${l.text}` })),
              { userId: me.userId, kind: "added", toStage: a.stage, text: "Moved across from Sage HR" },
            ],
          },
        },
      });
      summary.applicants++;
      if (any) summary.talentPool++;
      summary.comments += a.comments.length;
    }
  } catch (e) {
    // Leave what moved (each record is marked with its Sage id, so running again skips it)
    await prisma.recSageImport.update({ where: { id }, data: { status: "checked", summary: JSON.stringify({ ...summary, failed: (e as Error).message.slice(0, 200) }) } });
    return err(`The move stopped part way: ${(e as Error).message.slice(0, 200)}. Press Import again to carry on.`, 500);
  }
  await prisma.recSageImport.update({ where: { id }, data: { status: "imported", importedAt: new Date(), summary: JSON.stringify(summary) } });
  return { ok: true as const, summary };
}
