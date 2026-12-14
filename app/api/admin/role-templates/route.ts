// Role templates (14 Dec 2026), admins only. GET: the list (starters and saved). POST: save one
// (same id replaces it). DELETE ?id=: remove one (a starter is hidden; it can be saved again).
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { ROLE_TEMPLATES_KEY, mergeTemplates, readTemplate, type RoleTemplate } from "@/lib/roleTemplatesCore";

export const dynamic = "force-dynamic";
const MODULE_KEYS = ["bd", "productions", "crew", "venues", "tasks", "property", "finance", "sales", "marketing", "suppliers", "storage", "ask", "roadmap", "fun", "apps"] as const;

async function admin() {
  const u = (await auth())?.user as { id?: string; role?: string; name?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin") return { error: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
  return { userId: Number(u.id), name: u.name ?? null };
}
type Stored = { saved: RoleTemplate[]; removed: string[] };
async function load(): Promise<Stored> {
  try {
    const v = JSON.parse((await prisma.setting.findUnique({ where: { key: ROLE_TEMPLATES_KEY } }))?.value ?? "{}");
    return { saved: Array.isArray(v.saved) ? v.saved : [], removed: Array.isArray(v.removed) ? v.removed : [] };
  } catch { return { saved: [], removed: [] }; }
}
const store = (s: Stored) => prisma.setting.upsert({ where: { key: ROLE_TEMPLATES_KEY }, create: { key: ROLE_TEMPLATES_KEY, value: JSON.stringify(s) }, update: { value: JSON.stringify(s) } });

export async function GET() {
  const a = await admin(); if ("error" in a) return a.error;
  const s = await load();
  return NextResponse.json({ templates: mergeTemplates(s.saved, s.removed) });
}

export async function POST(req: NextRequest) {
  const a = await admin(); if ("error" in a) return a.error;
  let t: RoleTemplate;
  try { t = readTemplate(await req.json().catch(() => ({})), MODULE_KEYS); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
  const s = await load();
  if (s.saved.length >= 40 && !s.saved.some(x => x.id === t.id)) return NextResponse.json({ error: "That's 40 templates: remove one first" }, { status: 400 });
  s.saved = [...s.saved.filter(x => x.id !== t.id), t];
  s.removed = s.removed.filter(x => x !== t.id);
  await store(s);
  await audit({ area: "users", action: "role_template_saved", targetType: "user", label: `Role template: ${t.name}`, detail: `For ${t.role}s: ${t.perms.modules.join(", ") || "no modules"}` });
  return NextResponse.json({ template: t, templates: mergeTemplates(s.saved, s.removed) });
}

export async function DELETE(req: NextRequest) {
  const a = await admin(); if ("error" in a) return a.error;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const s = await load();
  s.saved = s.saved.filter(x => x.id !== id);
  if (!s.removed.includes(id)) s.removed.push(id);
  await store(s);
  await audit({ area: "users", action: "role_template_removed", targetType: "user", label: `Role template removed: ${id}` });
  return NextResponse.json({ templates: mergeTemplates(s.saved, s.removed) });
}
