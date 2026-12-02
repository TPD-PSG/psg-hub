// Admin → Hub Settings → Notifications (1 Dec 2026): the Hub's defaults for each kind of notification,
// and which are locked on in the Hub. PUT { defaults: { [kind]: { hub, email, whatsapp, locked } } }.
// A changed default applies to people added afterwards: everyone already in the Hub keeps theirs.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { NOTIFY_KINDS, isNotifyKind } from "@/lib/notifyKinds";
import { notifyDefaults, setDefaults } from "@/lib/notifyPrefs";

async function admin() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (u.role !== "admin") return NextResponse.json({ error: "Only admins set the notification defaults" }, { status: 403 });
  return null;
}

const view = async () => {
  const d = await notifyDefaults();
  return { kinds: NOTIFY_KINDS.map(k => ({ key: k.key, label: k.label, area: k.area, audience: k.audience, ...d[k.key] })) };
};

export async function GET() {
  const no = await admin();
  if (no) return no;
  return NextResponse.json(await view());
}

export async function PUT(req: Request) {
  const no = await admin();
  if (no) return no;
  const b = await req.json().catch(() => ({}));
  const d = b?.defaults;
  if (!d || typeof d !== "object" || Array.isArray(d) || !Object.keys(d).every(isNotifyKind)) return NextResponse.json({ error: "Unknown notification" }, { status: 400 });
  const { kept } = await setDefaults(d);
  return NextResponse.json({ ...(await view()), kept });
}
