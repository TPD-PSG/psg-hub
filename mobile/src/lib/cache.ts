import { kv as Storage } from "./kv";

// The phone's saved copy of what it last saw, so screens still open with no signal.

export async function readCache<T>(key: string): Promise<{ data: T; savedAt: string } | null> {
  const raw = await Storage.getItem(`cache:${key}`);
  if (!raw) return null;
  try { return JSON.parse(raw) as { data: T; savedAt: string }; } catch { return null; }
}

export async function writeCache<T>(key: string, data: T) {
  await Storage.setItem(`cache:${key}`, JSON.stringify({ data, savedAt: new Date().toISOString() }));
}

/** Forget everything (on sign-out): someone else may use this phone next. */
export async function clearCache() {
  await Storage.clear();
}
