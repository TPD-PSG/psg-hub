import { Platform } from "react-native";
import Storage from "expo-sqlite/kv-store";

// The phone's own small database for saved screens and the outbox. The web preview (only used to
// check screens on a computer) uses the browser's storage instead.
const web = Platform.OS === "web";
const ls = () => globalThis.localStorage;
export const kv = {
  getItem: (k: string): Promise<string | null> => (web ? Promise.resolve(ls()?.getItem(`kv:${k}`) ?? null) : Storage.getItem(k)),
  setItem: (k: string, v: string): Promise<void> => (web ? Promise.resolve(ls()?.setItem(`kv:${k}`, v)) : Storage.setItem(k, v)),
  clear: async (): Promise<void> => {
    if (!web) return Storage.clear();
    const s = ls();
    if (s) for (const k of Object.keys(s)) if (k.startsWith("kv:")) s.removeItem(k);
  },
};
