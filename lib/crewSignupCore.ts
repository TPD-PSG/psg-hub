// Replacing TeamTrack, stage 1c (7 Dec 2026): the public "join our crew" form. No private details here
// (those are asked for only once someone is approved). No database here, so the tests use it directly.
import { cleanSkills, isWorksFor, type WorksFor } from "./crewCore.ts";

export const SIGNUP_TYPES = { freelancer: "Freelancer (I invoice)", crew: "Crew (paid by self-bill)", unsure: "Not sure yet" } as const;
export type SignupType = keyof typeof SIGNUP_TYPES;
/** A confirm link works this long; after that they sign up again. */
export const CONFIRM_DAYS = 7;
/** The link to add private details after approval works this long. */
export const DETAILS_DAYS = 14;
/** Each address (IP) may send this many an hour. */
export const SIGNUPS_PER_HOUR = 3;

const EMAIL = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[a-z]{2,}$/i;
export const signupEmail = (v: unknown) => { const e = String(v ?? "").trim().toLowerCase(); return EMAIL.test(e) && e.length <= 200 ? e : null; };

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);

export type SignupInput = {
  name: string; email: string; phone: string | null; discipline: string; skills: string[];
  workerType: SignupType; worksFor: WorksFor; company: string | null; basedIn: string | null; message: string | null;
};

/** Checks the public form. Only what's needed to decide whether to add them. */
export function readSignup(b: Record<string, unknown>): { signup: SignupInput } | { error: string } {
  const name = text(b.name, 80);
  if (!name) return { error: "Add your name" };
  const email = signupEmail(b.email);
  if (!email) return { error: "That email address doesn't look right" };
  const discipline = text(b.discipline, 40);
  if (!discipline) return { error: "Say what you mainly do" };
  const phone = text(b.phone, 30);
  if (phone && !/^[+\d][\d ()-]{6,}$/.test(phone)) return { error: "That phone number doesn't look right" };
  if (b.agree !== true && b.agree !== "on" && b.agree !== "true") return { error: "Tick the box to say we can keep these details" };
  const type = typeof b.workerType === "string" && Object.prototype.hasOwnProperty.call(SIGNUP_TYPES, b.workerType) ? (b.workerType as SignupType) : "unsure";
  const skillsRaw = Array.isArray(b.skills) ? b.skills : typeof b.skills === "string" ? b.skills.split(",") : [];
  const message = typeof b.message === "string" && b.message.trim() ? b.message.trim().slice(0, 1000) : null;
  return {
    signup: {
      name, email, phone, discipline, skills: cleanSkills(skillsRaw) ?? [],
      workerType: type, worksFor: isWorksFor(b.worksFor) ? b.worksFor : "psg",
      company: text(b.company, 80), basedIn: text(b.basedIn, 60), message,
    },
  };
}

/** Is a confirm link still good? */
export const confirmOpen = (createdAt: Date, now = new Date()) => now.getTime() - createdAt.getTime() <= CONFIRM_DAYS * 86_400_000;
