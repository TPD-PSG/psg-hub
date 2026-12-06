// Checks a brand form (Marketing › Brands, budgets & approvers) before it's saved.
import { prisma } from "@/lib/prisma";
import { CHANNELS } from "@/lib/marketingCore";

type Fields = { name?: string; color?: string | null; voice?: string | null; guidance?: string | null; entityId?: number | null; active?: boolean };
type Out = { fields: Fields; channels: string[]; approverIds: number[]; hasChannels: boolean; hasApprovers: boolean };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

export async function brandData(body: Record<string, unknown>, creating: boolean): Promise<Out | { error: string }> {
  const fields: Fields = {};
  if (creating || "name" in body) {
    const name = text(body.name, 80);
    if (!name) return { error: "Give the brand a name" };
    fields.name = name;
  }
  if ("color" in body) {
    const c = text(body.color, 7);
    if (c && !/^#[0-9a-f]{6}$/i.test(c)) return { error: "Pick a colour" };
    fields.color = c;
  }
  if ("voice" in body) fields.voice = text(body.voice, 2000);
  if ("guidance" in body) fields.guidance = text(body.guidance, 4000);
  if ("active" in body) fields.active = body.active !== false;
  if ("entityId" in body) {
    const id = body.entityId == null || body.entityId === "" ? null : Number(body.entityId);
    if (id !== null && !(await prisma.entity.findUnique({ where: { id }, select: { id: true } }))) return { error: "That company isn't in the Hub" };
    fields.entityId = id;
  }
  const hasChannels = Array.isArray(body.channels);
  const channels = hasChannels ? [...new Set((body.channels as unknown[]).map(String))] : [];
  if (channels.some(c => !CHANNELS.some(x => x.key === c))) return { error: "Unknown channel" };
  const hasApprovers = Array.isArray(body.approverIds);
  const approverIds = hasApprovers ? [...new Set((body.approverIds as unknown[]).map(Number))] : [];
  if (approverIds.length) {
    const ok = await prisma.user.count({ where: { id: { in: approverIds }, deactivatedAt: null, role: { in: ["admin", "member"] } } });
    if (ok !== approverIds.length) return { error: "Approvers must be PSG staff" };
  }
  return { fields, channels, approverIds, hasChannels, hasApprovers };
}
