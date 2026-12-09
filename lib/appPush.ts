// PSG Hub / TWS Hub phone apps (9 Dec 2026): push to signed-in phones through Expo's push service
// (which passes to Apple and Google). Whatever someone has chosen to see in the Hub (the bell) also
// comes to their phone. Workshop kinds go to the TWS Hub app, the rest to PSG Hub; a notification with
// no kind goes to both. Only the live site sends (or a Mac with APP_PUSH_DEV=1), so tests never do.
import { prisma } from "@/lib/prisma";
import { kindDef } from "@/lib/notifyKinds";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

export type PushItem = { userId: number; title: string; body?: string | null; link?: string | null; kind?: string | null };

/** Which app a notification belongs in: null = either. */
export function appForKind(kind: string | null | undefined): "psg" | "tws" | null {
  if (!kind) return null;
  return kindDef(kind)?.needs?.space === "workshop" ? "tws" : "psg";
}

export const pushEnabled = () => process.env.NODE_ENV === "production" ? process.env.APP_PUSH_DISABLED !== "1" : process.env.APP_PUSH_DEV === "1";

/** The messages that would be sent (one per phone), without sending them. */
export async function pushMessages(items: PushItem[]) {
  if (!items.length) return [];
  const devices = await prisma.appDevice.findMany({
    where: { userId: { in: [...new Set(items.map(i => i.userId))] }, revokedAt: null, pushToken: { not: null } },
    select: { userId: true, app: true, pushToken: true },
  });
  return items.flatMap(i => {
    const app = appForKind(i.kind);
    return devices.filter(d => d.userId === i.userId && (!app || d.app === app)).map(d => ({
      to: d.pushToken!, title: i.title.slice(0, 120), body: i.body?.slice(0, 300) ?? undefined, sound: "default", priority: "high",
      data: { link: i.link ?? null, kind: i.kind ?? null },
    }));
  });
}

export async function sendAppPush(items: PushItem[]) {
  if (!pushEnabled()) return;
  const messages = await pushMessages(items);
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(chunk), signal: AbortSignal.timeout(8000),
      });
      const json = (await res.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null;
      // Phones that uninstalled the app: stop sending to them
      const gone = (json?.data ?? []).map((r, j) => (r.status === "error" && r.details?.error === "DeviceNotRegistered" ? chunk[j].to : null)).filter((t): t is string => !!t);
      if (gone.length) await prisma.appDevice.updateMany({ where: { pushToken: { in: gone } }, data: { pushToken: null } });
    } catch (e) {
      console.warn("[app push] not sent:", e instanceof Error ? e.message : e);
    }
  }
}
