// PSG Hub / TWS Hub apps (9 Dec 2026): something the phone saved with no signal (clock in, an expense,
// an incident, a tick), sent once it's back online. The phone gives each one its own key; the first
// answer is kept, so sending it again (a retry after a dropped connection) never does it twice.
// The request is passed to the Hub's own API as the same person, so every route's rules apply.
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { appDeviceFromRequest } from "@/lib/appAuth";
import { syncPathAllowed } from "@/lib/appAuthCore";

export const dynamic = "force-dynamic";

type Body = {
  key?: unknown; method?: unknown; path?: unknown; json?: unknown;
  form?: { fields?: Record<string, unknown>; files?: { field?: unknown; name?: unknown; type?: unknown; base64?: unknown }[] };
};

const internalBase = () => process.env.APP_SYNC_BASE ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;

export async function POST(req: Request) {
  const d = await appDeviceFromRequest(req);
  if (!d) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const b = await req.json().catch(() => ({})) as Body;
  const key = typeof b.key === "string" && /^[\w-]{8,100}$/.test(b.key) ? b.key : null;
  const method = typeof b.method === "string" && ["POST", "PUT", "PATCH", "DELETE"].includes(b.method) ? b.method : null;
  if (!key || !method || !syncPathAllowed(b.path)) return NextResponse.json({ error: "Not something the app can send" }, { status: 400 });
  const path = b.path;

  // Claim the key first: a second copy arriving at the same moment finds it taken
  let row = await prisma.appRequest.findUnique({ where: { deviceId_key: { deviceId: d.deviceId, key } } });
  if (row) {
    if (row.path !== path || row.method !== method) return NextResponse.json({ error: "That key was used for something else" }, { status: 409 });
    if (row.status === 0) return NextResponse.json({ error: "Still being saved. Try again in a moment." }, { status: 409 });
    return NextResponse.json({ replayed: true, status: row.status, body: safeParse(row.response) });
  }
  try {
    row = await prisma.appRequest.create({ data: { deviceId: d.deviceId, key, method, path } });
  } catch {
    return NextResponse.json({ error: "Still being saved. Try again in a moment." }, { status: 409 });
  }

  const h = await headers();
  const fwd: Record<string, string> = { authorization: req.headers.get("authorization")!, "x-forwarded-for": h.get("x-forwarded-for") ?? "" };
  let body: BodyInit | undefined;
  if (b.form && typeof b.form === "object") {
    const fd = new FormData();
    for (const [k, v] of Object.entries(b.form.fields ?? {})) if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") fd.append(k, String(v));
    for (const f of b.form.files ?? []) {
      if (typeof f.field !== "string" || typeof f.base64 !== "string") continue;
      fd.append(f.field, new Blob([Buffer.from(f.base64, "base64")], { type: typeof f.type === "string" ? f.type : "application/octet-stream" }), typeof f.name === "string" ? f.name : "file");
    }
    body = fd;
  } else if (b.json !== undefined) {
    body = JSON.stringify(b.json);
    fwd["content-type"] = "application/json";
  }

  let status = 502, out: unknown = { error: "The Hub didn't answer. It will be tried again." };
  try {
    const r = await fetch(internalBase() + path, { method, headers: fwd, body, redirect: "manual", signal: AbortSignal.timeout(60_000) });
    status = r.status;
    out = safeParse(await r.text());
  } catch { /* left as 502 */ }

  // A failure the phone should try again later (Hub down, overloaded): forget the key so the retry runs
  if (status >= 500 || status === 429) {
    await prisma.appRequest.delete({ where: { id: row.id } }).catch(() => {});
    return NextResponse.json({ replayed: false, status, body: out }, { status: 503 });
  }
  await prisma.appRequest.update({ where: { id: row.id }, data: { status, response: JSON.stringify(out).slice(0, 20_000) } });
  return NextResponse.json({ replayed: false, status, body: out });
}

function safeParse(s: string | null) {
  if (!s) return null;
  try { return JSON.parse(s); } catch { return s.slice(0, 2000); }
}
