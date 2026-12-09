// PSG Hub and TWS Hub phone apps, stage 1 (9 Dec 2026): the parts with no database, so they can be
// used anywhere (the proxy included) and tested on their own.
import crypto from "crypto";

export const APP_TOKEN_PREFIX = "hubapp_";
export const APPS = ["psg", "tws"] as const;
export type AppName = (typeof APPS)[number];
export const isAppName = (v: unknown): v is AppName => typeof v === "string" && (APPS as readonly string[]).includes(v);

export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** A sign-in code's hash: tied to the address it was sent to, so a code only works for that person. */
export const codeHash = (email: string, code: string) => sha256(`${email.trim().toLowerCase()}:${code.trim()}`);

export const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
export const newDeviceToken = () => APP_TOKEN_PREFIX + crypto.randomBytes(32).toString("base64url");

/** The app's token from an Authorization header, if it is one (other Bearer tokens, e.g. Night Run's, are left alone). */
export function appTokenFrom(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return m && m[1].startsWith(APP_TOKEN_PREFIX) ? m[1] : null;
}

/** Paths the app may replay through /api/app/v1/sync: Hub API calls only, never sync itself or sign-in. */
export function syncPathAllowed(path: unknown): path is string {
  if (typeof path !== "string" || !path.startsWith("/api/") || path.length > 500) return false;
  if (/[\s\\#]|\/\.\.?(\/|$)/.test(path)) return false;
  if (path.startsWith("/api/app/") || path.startsWith("/api/auth")) return false;
  return true;
}

/**
 * Which apps someone may use. TWS Hub: TWS people (home company is a workshop space), crew who work for
 * TWS, and admins. PSG Hub: PSG staff, PSG freelancers, crew who work for PSG, and admins. Clients and
 * designers use neither. Same login for both apps; each app shows only its own company's work.
 */
export function appsFor(p: { role: string; homeKind: string | null; crewWorksFor: string | null; workshopProfile: boolean }): AppName[] {
  if (p.role === "admin") return ["psg", "tws"];
  if (p.role === "client") return [];
  const tws = p.homeKind === "workshop" || p.crewWorksFor === "tws" || p.crewWorksFor === "both" || (p.role === "freelancer" && p.workshopProfile);
  let psg: boolean;
  if (p.role === "crew") psg = p.crewWorksFor !== "tws";
  else psg = p.homeKind !== "workshop" && !(p.role === "freelancer" && p.workshopProfile && p.crewWorksFor !== "both" && p.crewWorksFor !== "psg");
  return [...(psg ? ["psg" as const] : []), ...(tws ? ["tws" as const] : [])];
}
