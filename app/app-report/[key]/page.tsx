// Apps development stage 5 (15 Dec 2026): a PSG app's public "report a problem or idea" page, e.g.
// /app-report/ticketnest. No sign-in. Each app links to it; ?page= can carry where in the app they were.
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { initialsFor } from "@/lib/devAppsCore";
import AppReportForm from "./AppReportForm";

export const dynamic = "force-dynamic";

async function find(key: string) {
  return /^[a-z0-9-]{2,40}$/.test(key) ? prisma.devApp.findUnique({ where: { key }, select: { key: true, name: true, iconUrl: true, initials: true, colour: true } }) : null;
}

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  const app = await find((await params).key).catch(() => null);
  return { title: app ? `Report a problem or idea · ${app.name}` : "Report a problem", robots: { index: false } };
}

export default async function Page({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ page?: string }> }) {
  const [{ key }, { page }] = await Promise.all([params, searchParams]);
  const app = await find(key);
  if (!app) notFound();
  return <AppReportForm app={{ key: app.key, name: app.name, iconUrl: app.iconUrl, initials: initialsFor(app.name, app.initials), colour: app.colour }} page={typeof page === "string" ? page.slice(0, 300) : ""} />;
}
