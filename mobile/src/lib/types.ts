import type { AppName } from "./variant";

/** GET /api/app/v1/me (Hub lib/appAuth.ts appMe). */
export type Me = {
  id: number; name: string; email: string; role: "admin" | "member" | "freelancer" | "crew" | "client";
  avatarUrl: string | null; apps: AppName[]; thisApp: AppName | null;
  modules: string[]; finance: "full" | "view" | null;
  homeRole: string | null; workshopManager: boolean;
  homeCompany: { id: number; name: string; slug: string | null; kind: string | null } | null;
  crew: { id: number; workerType: string; worksFor: string } | null;
};

export type Notice = { id: number; title: string; body: string | null; link: string | null; read: boolean; kind: string | null; createdAt: string };
