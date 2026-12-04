// The Workshop's own sign-in page (4 Dec 2026): /tws shows the Hub's sign-in in TWS's logo and
// colours (from its space in Admin → Companies) and goes to the TWS home afterwards.
import { Suspense } from "react";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { spaceTokens } from "@/lib/spaceTheme";
import { LoginForm, type LoginBrand } from "@/components/LoginForm";

export const dynamic = "force-dynamic";
const SLUG = "tws";

async function loadBrand(): Promise<LoginBrand> {
  const e = await prisma.entity.findUnique({ where: { slug: SLUG }, select: { name: true, shortName: true, color: true, hasSpace: true, logoKey: true, logoData: true, logoMime: true } }).catch(() => null);
  const t = spaceTokens(e?.color ?? null);
  let logo: string | null = null;
  // The logo goes into the page itself: the logo route is for signed-in people only
  if (e?.logoMime?.startsWith("image/")) {
    const bytes = await loadFile(e.logoKey, e.logoData).catch(() => null);
    if (bytes && bytes.length < 1_500_000) logo = `data:${e.logoMime};base64,${bytes.toString("base64")}`;
  }
  return {
    name: e?.name ?? "The Workshop Stoke",
    shortName: e?.shortName ?? "TWS",
    logo,
    accent: t["--tws-accent"],
    accentInk: t["--tws-accent-ink"],
    home: e?.hasSpace ? `/spaces/${SLUG}` : "/",
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const b = await loadBrand();
  return { title: `Sign in · ${b.shortName}` };
}

export default async function TwsLoginPage() {
  const brand = await loadBrand();
  return (
    <Suspense>
      <LoginForm brand={brand} />
    </Suspense>
  );
}
