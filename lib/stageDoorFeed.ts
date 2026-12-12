// Stage Door people feed (12 Dec 2026). Stage Door is PSG's reception sign-in and fire roll call app; the Hub is
// its one source of people, so Stage Door never keeps its own staff list. Contract: docs/STAGE_DOOR_FEED.md
// (Stage Door's copy: stage-door/docs/HUB_PEOPLE_FEED.md). Stage Door calls with STAGE_DOOR_SYNC_TOKEN; the Hub
// never calls Stage Door. Read-only: nothing private (no rates, bank, phone or home details) leaves the Hub.
//
//   team       – staff logins (admin/member, not deactivated) whose home company is a workshop that signs in
//                with Stage Door (STAGE_DOOR_TEAM_COMPANIES, default "tws"). Department from their TWS staff profile.
//   freelancer – that workshop's staff profiles booked on a build TODAY (a BuildStaff "booked" whose dates include
//                today, or a week offer accepted for this week whose booking dates include today), unless they're
//                already in the team.
//   psg_staff  – every other staff login, who can sign in at any site.
//   unbooked   – every other TWS staff profile and PSG crew member (works for PSG or both), not booked today. The
//                tablet never lists them: they find their own name to sign in when popping in (12 Dec 2026).
//   psg_crew   – PSG crew and freelancers (Crew, works for PSG or both) booked TODAY on a crewing job at a
//                Stage Door site: a TWS hire, or a job whose location, delivery address or venue mentions one of
//                STAGE_DOOR_SITE_PLACES (default: TWS, PSG Storage and the PSG Stoke address). Decision 12 Dec 2026.
//
// Freelancers and crew only show on the days they're booked (decision 12 Dec 2026), so Stage Door syncs early each
// morning and through the day.
import { readFile } from "fs/promises";
import { join } from "path";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";

export const teamCompanies = () =>
  (process.env.STAGE_DOOR_TEAM_COMPANIES ?? "tws").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);

/** Words that mark a crewing job as being at a Stage Door site (TWS, PSG Storage, PSG Stoke). Case doesn't matter. */
export const sitePlaces = () =>
  (process.env.STAGE_DOOR_SITE_PLACES ?? "ST4 7AW,Cockshute,The Workshop Stoke,TWS,PSG Storage,PSG Stoke")
    .split(",").map(s => s.trim().toLowerCase()).filter(Boolean);

/** Whether any of a job's place texts names a Stage Door site. Short words (TWS) must match as a whole word. */
export function atSite(texts: (string | null | undefined)[], places = sitePlaces()): boolean {
  const hay = texts.filter(Boolean).join(" \n ").toLowerCase();
  if (!hay) return false;
  return places.some(w => (w.length <= 4 ? new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(hay) : hay.includes(w)));
}

/** The stretches of days a crew job covers: its own day, or each part of a run of days from a staffing coster. */
export function jobStretches(job: { date: Date; runDays: string | null }): { first: Date; last: Date }[] {
  try {
    const run = JSON.parse(job.runDays ?? "[]") as { date?: string; days?: number }[];
    const parts = run
      .filter(r => r?.date && !Number.isNaN(new Date(r.date).getTime()))
      .map(r => {
        const first = new Date(r.date!);
        return { first, last: new Date(first.getTime() + Math.max(0, Math.ceil(Number(r.days) || 1) - 1) * 86_400_000) };
      });
    if (parts.length) return parts;
  } catch { /* not a run */ }
  return [{ first: job.date, last: job.date }];
}

/** Whether a crew job has them working on a given day (midnight UTC), and when that stretch ends. */
export function bookedOn(job: { date: Date; runDays: string | null }, day: Date): Date | null {
  const t = day.getTime();
  const hit = jobStretches(job).find(p => p.first.getTime() <= t && t <= p.last.getTime());
  return hit ? hit.last : null;
}

export type FeedPerson = {
  ref: string;
  name: string;
  email: string | null;
  group: "team" | "freelancer" | "psg_staff" | "psg_crew" | "unbooked";
  company: string | null;
  role: string | null;
  department: string | null;
  bookedUntil: string | null;
  photoVersion: string | null;
};

const DISCIPLINE_ROLE: Record<string, string> = {
  carpentry: "Carpenter", fabrication: "Metalworker", scenic: "Scenic artist", props: "Props maker", crew: "Crew",
};

/** Today in London, as midnight UTC (how the Hub stores booking dates). */
export function londonToday(now = new Date()): Date {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Monday 00:00 UTC of this week, and the Sunday 23:59:59.999 after it. */
export function thisWeek(now = new Date()) {
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const sunday = new Date(monday.getTime() + 7 * 86_400_000 - 1);
  return { monday, sunday };
}

/** A version that changes when the photo does, without sending the photo itself. */
const userPhotoVersion = (avatarUrl: string | null, updatedAt: Date) => (avatarUrl ? `u${updatedAt.getTime()}` : null);
const profilePhotoVersion = (p: { photoKey: string | null; photoData: string | null; updatedAt: Date }) =>
  p.photoKey || p.photoData ? `s${p.updatedAt.getTime()}` : null;

export async function stageDoorPeople(now = new Date()): Promise<FeedPerson[]> {
  const companies = teamCompanies();
  const today = londonToday(now);
  const endOfToday = new Date(today.getTime() + 86_400_000 - 1);
  const { monday } = thisWeek(today);
  const [users, profiles] = await Promise.all([
    prisma.user.findMany({
      where: { role: { in: ["admin", "member"] }, deactivatedAt: null },
      select: { id: true, name: true, email: true, avatarUrl: true, updatedAt: true, workshopManager: true, homeEntity: { select: { slug: true, name: true, shortName: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.staffProfile.findMany({
      where: { archived: false, entity: { slug: { in: companies } } },
      select: {
        id: true, name: true, email: true, photoKey: true, photoData: true, updatedAt: true, primaryDiscipline: true,
        entity: { select: { slug: true } },
        bookings: {
          where: {
            startDate: { lte: endOfToday },
            endDate: { gte: today },
            OR: [{ status: "booked" }, { weeks: { some: { monday, status: "accepted" } } }],
          },
          select: { endDate: true, department: true },
        },
      },
    }),
  ]);

  const out: FeedPerson[] = [];
  const teamEmails = new Set<string>();
  const profileByEmail = new Map(profiles.filter(p => p.email).map(p => [p.email!.toLowerCase(), p]));

  for (const u of users) {
    const slug = u.homeEntity?.slug?.toLowerCase() ?? null;
    const team = !!slug && companies.includes(slug);
    const profile = profileByEmail.get(u.email.toLowerCase());
    if (team) teamEmails.add(u.email.toLowerCase());
    out.push({
      ref: `user:${u.id}`,
      name: u.name,
      email: u.email,
      group: team ? "team" : "psg_staff",
      company: team ? slug : null,
      role: u.workshopManager ? "Workshop manager" : team ? (profile?.primaryDiscipline ? DISCIPLINE_ROLE[profile.primaryDiscipline] ?? null : null) : (u.homeEntity?.shortName ?? u.homeEntity?.name ?? null),
      department: team ? (profile?.primaryDiscipline ?? null) : null,
      bookedUntil: null,
      // A team member without a Hub photo can still have one on their TWS staff profile
      photoVersion: userPhotoVersion(u.avatarUrl, u.updatedAt) ?? (team && profile ? profilePhotoVersion(profile) : null),
    });
  }

  const unbookedProfiles: typeof profiles = [];
  for (const p of profiles) {
    if (p.email && teamEmails.has(p.email.toLowerCase())) continue;
    if (!p.bookings.length) {
      unbookedProfiles.push(p);
      continue;
    }
    const ends = p.bookings.map(b => b.endDate).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime());
    const department = p.bookings[0]?.department ?? p.primaryDiscipline ?? null;
    out.push({
      ref: `staff:${p.id}`,
      name: p.name,
      email: p.email,
      group: "freelancer",
      company: p.entity.slug!.toLowerCase(),
      role: department ? `Freelance ${(DISCIPLINE_ROLE[department] ?? department).toLowerCase()}` : "Freelancer",
      department,
      bookedUntil: (ends[0] ?? endOfToday).toISOString(),
      photoVersion: profilePhotoVersion(p),
    });
  }

  // PSG crew and freelancers booked today on a job at a Stage Door site
  const listedEmails = new Set(out.map(p => p.email?.toLowerCase()).filter(Boolean) as string[]);
  const listedUsers = new Set(users.map(u => u.id));
  const offers = await prisma.crewOffer.findMany({
    where: {
      status: "booked",
      crew: { worksFor: { in: ["psg", "both"] } },
      // A run's first day can be up to a few weeks before this week; jobDays() checks the run properly below
      job: { date: { gte: new Date(today.getTime() - 42 * 86_400_000), lte: endOfToday } },
    },
    select: {
      crew: { select: { id: true, name: true, email: true, discipline: true, userId: true, updatedAt: true, user: { select: { avatarUrl: true, updatedAt: true } }, staffProfiles: { where: { archived: false }, select: { photoKey: true, photoData: true, updatedAt: true }, take: 1 } } },
      job: {
        select: {
          date: true, runDays: true, role: true, location: true,
          hire: { select: { deliveryTo: true, entity: { select: { slug: true } } } },
          production: { select: { venue: true, venueRef: { select: { name: true, address: true, postcode: true } } } },
        },
      },
    },
  });
  const crewOut = new Map<number, FeedPerson>();
  for (const o of offers) {
    const last = bookedOn(o.job, today);
    if (!last) continue;
    const twsHire = !!o.job.hire?.entity?.slug && companies.includes(o.job.hire.entity.slug.toLowerCase());
    const v = o.job.production?.venueRef;
    if (!twsHire && !atSite([o.job.location, o.job.hire?.deliveryTo, o.job.production?.venue, v?.name, v?.address, v?.postcode])) continue;
    const c = o.crew;
    if ((c.userId && listedUsers.has(c.userId)) || (c.email && listedEmails.has(c.email.toLowerCase()))) continue;
    const seen = crewOut.get(c.id);
    if (seen) {
      if (last.toISOString() > seen.bookedUntil!) seen.bookedUntil = last.toISOString();
      continue;
    }
    const sp = c.staffProfiles[0];
    crewOut.set(c.id, {
      ref: `crew:${c.id}`,
      name: c.name,
      email: c.email,
      group: "psg_crew",
      company: "psg",
      role: o.job.role || c.discipline || "Crew",
      department: null,
      bookedUntil: last.toISOString(),
      photoVersion: (c.user ? userPhotoVersion(c.user.avatarUrl, c.user.updatedAt) : null) ?? (sp ? profilePhotoVersion(sp) : null),
    });
  }
  out.push(...[...crewOut.values()].sort((a, b) => a.name.localeCompare(b.name)));

  // Not booked today: they can still find their own name on the tablet if they pop in
  const known = new Set(out.map(p => p.email?.toLowerCase()).filter(Boolean) as string[]);
  const knownCrew = new Set([...crewOut.keys()]);
  const unbooked: FeedPerson[] = [];
  for (const p of unbookedProfiles) {
    if (p.email && known.has(p.email.toLowerCase())) continue;
    if (p.email) known.add(p.email.toLowerCase());
    unbooked.push({
      ref: `staff:${p.id}`, name: p.name, email: p.email, group: "unbooked", company: p.entity.slug!.toLowerCase(),
      role: p.primaryDiscipline ? `Freelance ${(DISCIPLINE_ROLE[p.primaryDiscipline] ?? p.primaryDiscipline).toLowerCase()}` : "Freelancer",
      department: p.primaryDiscipline ?? null, bookedUntil: null, photoVersion: profilePhotoVersion(p),
    });
  }
  const crew = await prisma.crew.findMany({
    where: { worksFor: { in: ["psg", "both"] } },
    select: { id: true, name: true, email: true, discipline: true, userId: true, user: { select: { avatarUrl: true, updatedAt: true } }, staffProfiles: { where: { archived: false }, select: { photoKey: true, photoData: true, updatedAt: true }, take: 1 } },
  });
  for (const c of crew) {
    if (knownCrew.has(c.id) || (c.userId && listedUsers.has(c.userId))) continue;
    if (c.email && known.has(c.email.toLowerCase())) continue;
    if (c.email) known.add(c.email.toLowerCase());
    const sp = c.staffProfiles[0];
    unbooked.push({
      ref: `crew:${c.id}`, name: c.name, email: c.email, group: "unbooked", company: "psg", role: c.discipline || "Crew",
      department: null, bookedUntil: null,
      photoVersion: (c.user ? userPhotoVersion(c.user.avatarUrl, c.user.updatedAt) : null) ?? (sp ? profilePhotoVersion(sp) : null),
    });
  }
  out.push(...unbooked.sort((a, b) => a.name.localeCompare(b.name)));
  return out;
}

// ── Today's planned visits (12 Dec 2026) ───────────────────────────────────────────────────────────────
// Visits booked on a workshop's builds (JobVisit) for today. The build's PM is the host (else a workshop
// manager of that company). A designer or client with a Hub login (matched by email) brings their Hub photo.
export type FeedVisit = {
  ref: string; // "jobvisit:N"
  visitorRef: string | null; // "contact:N" when they're one of the build's contacts: the same person across visits
  site: string; // the build's company (Entity.slug), which Stage Door maps to a site, e.g. "tws"
  name: string;
  company: string | null;
  role: string | null;
  build: string; // "J-2026-014 · Les Mis set"
  hostRef: string | null; // "user:N", the build's PM
  hostName: string | null;
  notes: string | null;
  photoVersion: string | null;
};

export async function stageDoorVisits(now = new Date()): Promise<FeedVisit[]> {
  const today = londonToday(now);
  const visits = await prisma.jobVisit.findMany({
    where: { date: today, job: { entity: { slug: { in: teamCompanies() } }, status: { not: "cancelled" } } },
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, company: true, role: true, notes: true, contactId: true,
      contact: { select: { email: true } },
      job: { select: { number: true, title: true, entity: { select: { slug: true } }, pmUser: { select: { id: true, name: true, deactivatedAt: true } } } },
    },
  });
  // A build without a PM: its workshop's manager is told instead (the first, by name)
  const managers = visits.some(v => !v.job.pmUser || v.job.pmUser.deactivatedAt)
    ? await prisma.user.findMany({ where: { workshopManager: true, deactivatedAt: null, role: { in: ["admin", "member"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, homeEntity: { select: { slug: true } } } })
    : [];
  const emails = [...new Set(visits.map(v => v.contact?.email?.toLowerCase()).filter(Boolean) as string[])];
  const users = emails.length ? await prisma.user.findMany({ where: { email: { in: emails }, deactivatedAt: null }, select: { email: true, avatarUrl: true, updatedAt: true } }) : [];
  const byEmail = new Map(users.map(u => [u.email.toLowerCase(), u]));
  return visits.map(v => {
    const u = v.contact?.email ? byEmail.get(v.contact.email.toLowerCase()) : undefined;
    const pm = (v.job.pmUser && !v.job.pmUser.deactivatedAt ? v.job.pmUser : null)
      ?? managers.find(m => m.homeEntity?.slug === v.job.entity?.slug) ?? managers[0] ?? null;
    return {
      ref: `jobvisit:${v.id}`, visitorRef: v.contactId ? `contact:${v.contactId}` : null, site: v.job.entity?.slug ?? "",
      name: v.name, company: v.company, role: v.role, notes: v.notes,
      build: `${v.job.number} · ${v.job.title}`,
      hostRef: pm ? `user:${pm.id}` : null, hostName: pm?.name ?? null,
      photoVersion: u ? userPhotoVersion(u.avatarUrl, u.updatedAt) : null,
    };
  });
}

const AVATAR_DIR = process.env.NODE_ENV === "production" ? "/data/avatars" : join(process.cwd(), "public", "avatars");
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** A Hub avatar ("/api/avatars/<file>") read from disk. */
async function avatarFile(url: string): Promise<{ bytes: Buffer; mime: string } | null> {
  const file = url.match(/^\/api\/avatars\/([A-Za-z0-9_.-]+)$/)?.[1];
  if (!file || file.includes("..")) return null;
  const mime = MIME[file.split(".").pop()!.toLowerCase()];
  const bytes = mime ? await readFile(join(AVATAR_DIR, file)).catch(() => null) : null;
  return bytes && mime ? { bytes, mime } : null;
}

/** The photo for a feed ref, only for someone the feed lists right now. */
export async function stageDoorPhoto(ref: string): Promise<{ bytes: Buffer; mime: string } | null> {
  const v = /^jobvisit:(\d+)$/.exec(ref);
  if (v) {
    // Only a visit booked for today, and only their own Hub login's photo
    const visit = await prisma.jobVisit.findFirst({ where: { id: Number(v[1]), date: londonToday() }, select: { contact: { select: { email: true } } } });
    const email = visit?.contact?.email?.toLowerCase();
    const u = email ? await prisma.user.findFirst({ where: { email, deactivatedAt: null }, select: { avatarUrl: true } }) : null;
    return u?.avatarUrl ? avatarFile(u.avatarUrl) : null;
  }
  const m = /^(user|staff|crew):(\d+)$/.exec(ref);
  if (!m) return null;
  const listed = (await stageDoorPeople()).find(p => p.ref === ref);
  if (!listed?.photoVersion) return null;
  const id = Number(m[2]);
  if (m[1] === "crew") {
    // Their Hub login's photo, else a linked TWS staff profile's
    const c = await prisma.crew.findUnique({ where: { id }, select: { user: { select: { avatarUrl: true } }, staffProfiles: { where: { archived: false }, select: { photoKey: true, photoData: true, photoMime: true }, take: 1 } } });
    const avatar = c?.user?.avatarUrl ? await avatarFile(c.user.avatarUrl) : null;
    if (avatar) return avatar;
    const sp = c?.staffProfiles[0];
    const bytes = sp ? await loadFile(sp.photoKey, sp.photoData).catch(() => null) : null;
    return bytes ? { bytes, mime: sp!.photoMime ?? "image/jpeg" } : null;
  }
  if (m[1] === "user") {
    const u = await prisma.user.findUnique({ where: { id }, select: { avatarUrl: true, email: true } });
    const avatar = u?.avatarUrl ? await avatarFile(u.avatarUrl) : null;
    if (avatar) return avatar;
    // Fall back to their TWS staff profile photo
    const profiles = u ? await prisma.staffProfile.findMany({ where: { archived: false, email: { not: null }, entity: { slug: { in: teamCompanies() } } }, select: { email: true, photoKey: true, photoData: true, photoMime: true } }) : [];
    const profile = profiles.find(p => p.email!.toLowerCase() === u!.email.toLowerCase());
    if (!profile) return null;
    const bytes = await loadFile(profile.photoKey, profile.photoData).catch(() => null);
    return bytes ? { bytes, mime: profile.photoMime ?? "image/jpeg" } : null;
  }
  const p = await prisma.staffProfile.findUnique({ where: { id }, select: { photoKey: true, photoData: true, photoMime: true } });
  if (!p) return null;
  const bytes = await loadFile(p.photoKey, p.photoData).catch(() => null);
  return bytes ? { bytes, mime: p.photoMime ?? "image/jpeg" } : null;
}
