// Which kinds of notification each person can get (2 Dec 2026): only the ones for parts of the Hub
// they can open (see `needs` in lib/notifyKinds). Read fresh each time, so a change in Admin → Users
// applies straight away: someone given the TWS space starts seeing its notifications and settings.
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { spacesFor } from "@/lib/spaces";
import { kindDef, type KindDef } from "@/lib/notifyKinds";
import { eventsRoleOf } from "@/lib/eventsCore";

type Who = { id: number; role: string; permissions: string | null };

function audienceOk(u: { role: string }, k: KindDef) {
  return (k.audience === "client") === (u.role === "client");
}

async function checker(u: Who, settings = true) {
  let spaceKinds: Set<string> | null = null;
  const perms = parsePerms(u.permissions);
  return async (k: KindDef) => {
    if (settings && !audienceOk(u, k)) return false;
    if (!k.needs || u.role === "admin") return true;
    // Events goes by the events role: the Finance tick counts as Finance there (Events stage 5.2)
    if (k.needs.module === "events" ? !eventsRoleOf(u.role, u.permissions) : k.needs.module && !canAccess(perms, k.needs.module, u.role)) return false;
    if (k.needs.space) {
      spaceKinds ??= new Set((await spacesFor({ id: u.id, role: u.role })).map(s => s.kind ?? "workshop"));
      if (!spaceKinds.has(k.needs.space)) return false;
    }
    return true;
  };
}

/** The kinds (from `kinds`) one person can get. */
export async function kindsFor<K extends KindDef>(userId: number, kinds: readonly K[]): Promise<K[]> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, permissions: true } });
  if (!u) return [];
  const ok = await checker(u);
  const out: K[] = [];
  for (const k of kinds) if (await ok(k)) out.push(k);
  return out;
}

/** For a batch of notifications: the `${userId}|${kind}` pairs that may be sent (the `needs` rule only;
 *  who a notification is addressed to is otherwise up to the code sending it). */
export async function allowedPairs(pairs: { userId: number; kind: string }[]): Promise<Set<string>> {
  const out = new Set<string>();
  const ids = [...new Set(pairs.map(p => p.userId))];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, role: true, permissions: true } })).map(u => [u.id, u]));
  const checks = new Map<number, Awaited<ReturnType<typeof checker>>>();
  for (const p of pairs) {
    const u = users.get(p.userId), k = kindDef(p.kind);
    if (!u || !k) continue;
    if (!checks.has(u.id)) checks.set(u.id, await checker(u, false));
    if (await checks.get(u.id)!(k)) out.add(`${p.userId}|${p.kind}`);
  }
  return out;
}
