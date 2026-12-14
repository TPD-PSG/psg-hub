// Duplicate check (14 Dec 2026): look-alike venues, suppliers and contacts, for PSG staff.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import LookAlikesView from "./LookAlikesView";

export default async function LookAlikesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (role !== "admin" && role !== "member") redirect("/");
  const k = (await searchParams).kind;
  return <LookAlikesView start={k === "suppliers" || k === "contacts" ? k : "venues"} />;
}
