import { kv as Storage } from "./kv";
import { Directory, File, Paths } from "expo-file-system";
import { api, ApiError } from "./api";

// Things done with no signal (clock in, an expense, days off, a tick) wait here and send themselves
// when the phone is back online. Each goes through the Hub's /api/app/v1/sync with its own key, so a
// retry after a dropped connection never saves it twice. Bank details are never queued.

const KEY = "outbox";
export type OutboxFile = { field: string; uri: string; name: string; type: string };
export type OutboxItem = {
  id: string; label: string; createdAt: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE"; path: string;
  json?: unknown;
  form?: { fields: Record<string, string>; files?: OutboxFile[] };
  error?: string; // the Hub said no: shown to the person to fix or discard
};
type SyncAnswer = { replayed: boolean; status: number; body: { error?: string } | null };

type Listener = (items: OutboxItem[]) => void;
const listeners = new Set<Listener>();
export const onOutboxChange = (fn: Listener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export async function readOutbox(): Promise<OutboxItem[]> {
  const raw = await Storage.getItem(KEY);
  try { return raw ? (JSON.parse(raw) as OutboxItem[]) : []; } catch { return []; }
}
async function save(items: OutboxItem[]) {
  await Storage.setItem(KEY, JSON.stringify(items));
  listeners.forEach((fn) => fn(items));
}

/** Keep a copy of a photo somewhere that lasts until it's sent. */
function keepFile(f: OutboxFile): OutboxFile {
  const dir = new Directory(Paths.document, "outbox");
  if (!dir.exists) dir.create();
  const copy = new File(dir, `${Date.now()}-${f.name.replace(/[^\w.-]/g, "_")}`);
  new File(f.uri).copy(copy);
  return { ...f, uri: copy.uri };
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function toBase64(buf: ArrayBuffer) {
  const b = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < b.length ? B64[n & 63] : "=");
  }
  return out;
}

const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export async function enqueue(item: Omit<OutboxItem, "id" | "createdAt">) {
  const form = item.form ? { ...item.form, files: item.form.files?.map(keepFile) } : undefined;
  await save([...(await readOutbox()), { ...item, form, id: newKey(), createdAt: new Date().toISOString() }]);
}

export async function discard(id: string) {
  const items = await readOutbox();
  for (const f of items.find((i) => i.id === id)?.form?.files ?? []) { const file = new File(f.uri); if (file.exists) file.delete(); }
  await save(items.filter((i) => i.id !== id));
}

/** Send one through the Hub's safe-resend route. Throws ApiError(0) with no signal. */
async function sendOne(item: OutboxItem): Promise<SyncAnswer> {
  const form = item.form && {
    fields: item.form.fields,
    files: await Promise.all((item.form.files ?? []).map(async (f) => ({ field: f.field, name: f.name, type: f.type, base64: toBase64(await new File(f.uri).arrayBuffer()) }))),
  };
  return api<SyncAnswer>("/api/app/v1/sync", { json: { key: item.id, method: item.method, path: item.path, ...(form ? { form } : { json: item.json ?? {} }) } });
}

let flushing = false;
/** Try everything waiting, oldest first. Stops at the first sign of no signal. Returns how many went. */
export async function flushOutbox(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const item of await readOutbox()) {
      if (item.error) continue;
      try {
        const r = await sendOne(item);
        if (r.status >= 400) {
          const items = await readOutbox();
          await save(items.map((i) => (i.id === item.id ? { ...i, error: r.body?.error ?? "The Hub didn't accept this." } : i)));
          continue;
        }
        await discard(item.id);
        sent++;
      } catch (e) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 409 && e.status !== 429) {
          const items = await readOutbox();
          await save(items.map((i) => (i.id === item.id ? { ...i, error: e.message } : i)));
          continue;
        }
        break; // no signal, signed out, still saving or the Hub busy: try again later
      }
    }
  } finally {
    flushing = false;
  }
  return sent;
}
