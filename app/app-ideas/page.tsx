// Apps development stage 10 (16 Dec 2026): "Suggest an app idea", for any PSG staff (admins and members). Shows the
// person's own ideas and what was decided. The apps team scores and decides in PSG Apps › Ideas.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { myIdeas } from "@/lib/devIdeas";
import { SuggestIdea } from "@/components/apps/DevIdeas";

export const dynamic = "force-dynamic";
export const metadata = { title: "Suggest an app idea · PSG Hub" };

export default async function Page() {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const id = Number((session?.user as { id?: string } | undefined)?.id);
  if (!session || !Number.isInteger(id)) redirect("/login");
  if (role !== "admin" && role !== "member") redirect("/");
  const [apps, ideas] = await Promise.all([prisma.devApp.findMany({ select: { key: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }), myIdeas(id)]);
  return <div className="p-4 sm:p-6"><SuggestIdea apps={apps} initial={ideas} /></div>;
}
