import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import * as Device from "expo-device";
import { secureGet, secureSet } from "./secure";
import * as LocalAuthentication from "expo-local-authentication";
import { useNetworkState } from "expo-network";
import { api, ApiError, getToken, setToken } from "./api";
import { clearCache, readCache, writeCache } from "./cache";
import { discard, flushOutbox, readOutbox } from "./outbox";
import { registerForPush } from "./push";
import { APP } from "./variant";
import type { Me } from "./types";

// Signing in: an emailed code, then this phone keeps its own token (in the secure store) and stays
// signed in. With Face ID (or a fingerprint) on, the app asks for it when it opens, and again after
// 15 minutes in the background.

type Session =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "locked"; me: Me | null }
  | { status: "signedIn"; me: Me };

type Ctx = {
  session: Session;
  askForCode: (email: string) => Promise<void>;
  signInWithCode: (email: string, code: string, appCode?: string) => Promise<void>;
  unlock: () => Promise<boolean>;
  signOut: () => Promise<void>;
  reloadMe: () => Promise<void>;
  faceId: { available: boolean; on: boolean; label: string; set: (on: boolean) => Promise<void> };
};
const SessionContext = createContext<Ctx | null>(null);

const FACE_KEY = "hub.faceId";
const LOCK_AFTER_MS = 15 * 60_000;

async function biometricLabel() {
  const types: LocalAuthentication.AuthenticationType[] = await LocalAuthentication.supportedAuthenticationTypesAsync().catch(() => []);
  if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) return Platform.OS === "ios" ? "Face ID" : "Face unlock";
  if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) return Platform.OS === "ios" ? "Touch ID" : "Fingerprint";
  return "Face ID";
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const [face, setFace] = useState({ available: false, on: false, label: "Face ID" });
  const backgroundAt = useRef<number | null>(null);

  const loadMe = useCallback(async (): Promise<Me | null> => {
    try {
      const me = await api<Me>("/api/app/v1/me");
      await writeCache("me", me);
      return me;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) throw e;
      return (await readCache<Me>("me"))?.data ?? null; // no signal: what the phone already knows
    }
  }, []);

  const forget = useCallback(async () => {
    await setToken(null);
    // Someone else may use this phone next: forget this person's saved screens and anything unsent.
    for (const i of await readOutbox()) await discard(i.id);
    await clearCache();
    setSession({ status: "signedOut" });
  }, []);

  const enter = useCallback(async () => {
    try {
      const me = await loadMe();
      if (!me) { setSession({ status: "signedOut" }); return; }
      setSession({ status: "signedIn", me });
      registerForPush().catch(() => null);
      flushOutbox().catch(() => null);
    } catch {
      await forget(); // the token was ended (signed out elsewhere, or the login no longer uses this app)
    }
  }, [loadMe, forget]);

  useEffect(() => {
    (async () => {
      const [hw, enrolled, saved, label] = await Promise.all([
        LocalAuthentication.hasHardwareAsync().catch(() => false),
        LocalAuthentication.isEnrolledAsync().catch(() => false),
        secureGet(FACE_KEY),
        biometricLabel(),
      ]);
      const available = hw && enrolled;
      const on = available && saved !== "off";
      setFace({ available, on, label });
      if (!(await getToken())) { setSession({ status: "signedOut" }); return; }
      if (on) setSession({ status: "locked", me: (await readCache<Me>("me"))?.data ?? null });
      else await enter();
    })();
  }, [enter]);

  // Lock again after a while in the background
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") backgroundAt.current = Date.now();
      if (s === "active") {
        const away = backgroundAt.current ? Date.now() - backgroundAt.current : 0;
        backgroundAt.current = null;
        if (face.on && away > LOCK_AFTER_MS) setSession((cur) => (cur.status === "signedIn" ? { status: "locked", me: cur.me } : cur));
        else flushOutbox().catch(() => null);
      }
    });
    return () => sub.remove();
  }, [face.on]);

  const askForCode = useCallback(async (email: string) => {
    await api("/api/app/v1/auth/code", { json: { email, app: APP }, noAuth: true });
  }, []);

  // appCode: staff logins' authenticator app code (two-step sign-in, 13 Dec 2026)
  const signInWithCode = useCallback(async (email: string, code: string, appCode?: string) => {
    const res = await api<{ token: string; me: Me }>("/api/app/v1/auth/verify", {
      noAuth: true,
      json: { email, code, ...(appCode ? { appCode } : {}), app: APP, platform: Platform.OS === "android" ? "android" : "ios", deviceName: Device.deviceName ?? Device.modelName ?? undefined },
    });
    await setToken(res.token);
    await writeCache("me", res.me);
    setSession({ status: "signedIn", me: res.me });
    registerForPush().catch(() => null);
  }, []);

  const unlock = useCallback(async () => {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: `Unlock ${APP === "tws" ? "TWS Hub" : "PSG Hub"}`, cancelLabel: "Cancel" });
    if (!r.success) return false;
    await enter();
    return true;
  }, [enter]);

  const signOut = useCallback(async () => {
    await api("/api/app/v1/auth/sign-out", { method: "POST" }).catch(() => null);
    await forget();
  }, [forget]);

  const reloadMe = useCallback(async () => {
    try {
      const me = await loadMe();
      if (me) setSession((cur) => (cur.status === "signedIn" ? { status: "signedIn", me } : cur));
    } catch {
      await forget();
    }
  }, [loadMe, forget]);

  const setFaceOn = useCallback(async (on: boolean) => {
    if (on) {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: `Turn on ${face.label}` });
      if (!r.success) return;
    }
    await secureSet(FACE_KEY, on ? "on" : "off");
    setFace((f) => ({ ...f, on }));
  }, [face.label]);

  return (
    <SessionContext.Provider value={{ session, askForCode, signInWithCode, unlock, signOut, reloadMe, faceId: { ...face, set: setFaceOn } }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}

/** The signed-in person (only use inside the signed-in screens). */
export function useMe(): Me {
  const { session } = useSession();
  if (session.status !== "signedIn") throw new Error("Not signed in");
  return session.me;
}

/** Online means the internet is actually reachable, not just Wi-Fi joined. */
export function useOnline() {
  const s = useNetworkState();
  return s.isInternetReachable ?? s.isConnected ?? true;
}

/**
 * Data saved on the phone and refreshed when there's signal: shows the saved copy at once, then
 * swaps in fresh data. Sends anything waiting in the outbox first.
 */
export function useSaved<T>(key: string, path: string | null) {
  const online = useOnline();
  const [state, setState] = useState<{ data: T | null; savedAt: string | null; loading: boolean; error: string | null }>({ data: null, savedAt: null, loading: true, error: null });

  const refresh = useCallback(async () => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      await flushOutbox().catch(() => 0);
      const data = await api<T>(path);
      await writeCache(key, data);
      setState({ data, savedAt: new Date().toISOString(), loading: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e instanceof ApiError && e.status !== 0 ? e.message : null }));
    }
  }, [key, path]);

  useEffect(() => {
    let live = true;
    readCache<T>(key).then((c) => { if (live && c) setState((s) => (s.data ? s : { ...s, data: c.data, savedAt: c.savedAt })); });
    return () => { live = false; };
  }, [key]);

  useEffect(() => { if (online) refresh(); }, [online, refresh]);

  return { ...state, online, refresh, set: (data: T) => { setState((s) => ({ ...s, data })); writeCache(key, data).catch(() => null); } };
}
