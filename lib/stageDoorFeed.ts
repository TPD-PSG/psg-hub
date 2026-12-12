// Stage Door people feed (12 Dec 2026). Stage Door is PSG's reception sign-in and fire roll call app; the Hub is
// its one source of people, so Stage Door never keeps its own staff list. Contract: docs/STAGE_DOOR_FEED.md
// (Stage Door's copy: stage-door/docs/HUB_PEOPLE_FEED.md). Stage Door calls with STAGE_DOOR_SYNC_TOKEN; the Hub
// never calls Stage Door. Read-only: nothing private (no rates, bank, phone or home details) leaves the Hub.
//
//   team       – staff logins (admin/member, not deactivated) whose home company is a workshop that signs in
//                with Stage Door (STAGE_DOOR_TEAM_COMPANIES, default "tws"). Department from their TWS staff profile.
//   freelancer – that workshop's staff profiles booked on a build this week (BuildStaff "booked" over the week,
//                or a week offer accepted for this Monday), unless they're already in the team.
//   psg_staff  – every other staff login, who can sign in at any site.
import { readFile } from "fs/promises";
import { join } from "path";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";

export const teamCompanies = () =>
  (process.env.STAGE_DOOR_TEAM_COMPANIES ?? "tws").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);

export type FeedPerson = {
  ref: string;
  name: string;
  email: string | null;
  group: "team" | "freelancer" | "psg_staff";
  company: string | null;
  role: string | null;
  department: string | null;
  bookedUntil: string | null;
  photoVersion: string | null;
};

const DISCIPLINE_ROLE: Record<string, string> = {
  carpentry: "Carpenter", fabrication: "Metalworker", scenic: "Scenic artist", props: "Props maker", crew: "Crew",
};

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
  const { monday, sunday } = thisWeek(now);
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
            OR: [
              { status: "booked", startDate: { lte: sunday }, endDate: { gte: monday } },
              { weeks: { some: { monday, status: "accepted" } } },
            ],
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

  for (const p of profiles) {
    if (!p.bookings.length) continue;
    if (p.email && teamEmails.has(p.email.toLowerCase())) continue;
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
      bookedUntil: (ends[0] ?? sunday).toISOString(),
      photoVersion: profilePhotoVersion(p),
    });
  }
  return out;
}

const AVATAR_DIR = process.env.NODE_ENV === "production" ? "/data/avatars" : join(process.cwd(), "public", "avatars");
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** The photo for a feed ref, only for someone the feed lists right now. */
export async function stageDoorPhoto(ref: string): Promise<{ bytes: Buffer; mime: string } | null> {
  const m = /^(user|staff):(\d+)$/.exec(ref);
  if (!m) return null;
  const listed = (await stageDoorPeople()).find(p => p.ref === ref);
  if (!listed?.photoVersion) return null;
  const id = Number(m[2]);
  if (m[1] === "user") {
    const u = await prisma.user.findUnique({ where: { id }, select: { avatarUrl: true, email: true } });
    const file = u?.avatarUrl?.match(/^\/api\/avatars\/([A-Za-z0-9_.-]+)$/)?.[1];
    if (file && !file.includes("..")) {
      const mime = MIME[file.split(".").pop()!.toLowerCase()];
      const bytes = mime ? await readFile(join(AVATAR_DIR, file)).catch(() => null) : null;
      if (bytes && mime) return { bytes, mime };
    }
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
