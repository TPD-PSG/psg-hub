import Constants from "expo-constants";
import { secureDelete, secureGet, secureSet } from "./secure";
import { fetch } from "expo/fetch";

// Talks to the Hub. Store builds use the live Hub. In development, the Mac running the Hub
// (`npm run dev`, port 3000) that also serves this app's code. HUB_URL (app.config.ts) overrides both.
const LIVE = "https://hub.production-solutions.group";
const TOKEN_KEY = "hub.token";

export function apiBase(): string {
  const configured = Constants.expoConfig?.extra?.apiUrl as string | null | undefined;
  if (configured) return configured.replace(/\/$/, "");
  if (!__DEV__) return LIVE;
  const host = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";
  return `http://${host}:3000`;
}

export const getToken = () => secureGet(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? secureSet(TOKEN_KEY, t) : secureDelete(TOKEN_KEY));

export class ApiError extends Error {
  constructor(public status: number, message: string, public body: Record<string, unknown> = {}) { super(message); }
}
/** True when the request never reached the Hub (no signal). */
export const isOffline = (e: unknown) => e instanceof ApiError && e.status === 0;

type Init = { method?: string; json?: unknown; form?: FormData; noAuth?: boolean };

/** Any Hub API path (/api/...), as the signed-in person. */
export async function api<T = unknown>(path: string, init: Init = {}): Promise<T> {
  const token = init.noAuth ? null : await getToken();
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method: init.method ?? (init.json !== undefined || init.form ? "POST" : "GET"),
      headers: {
        Accept: "application/json",
        ...(init.json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
    });
  } catch {
    throw new ApiError(0, "No signal.");
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new ApiError(res.status, body.error ?? body.message ?? "Something went wrong.", body as Record<string, unknown>);
  return body as T;
}

/** A plain message for an error, for showing under a form. */
export const errorText = (e: unknown) =>
  isOffline(e) ? "No signal. Try again when you're back online." : e instanceof Error ? e.message : "Something went wrong.";
