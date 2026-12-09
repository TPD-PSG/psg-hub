import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

// The phone's secure store (Keychain / Keystore). The web preview, used only to check screens on a
// computer, has none, so it uses the browser's storage instead.
const web = Platform.OS === "web";
export const secureGet = (k: string): Promise<string | null> => (web ? Promise.resolve(globalThis.localStorage?.getItem(k) ?? null) : SecureStore.getItemAsync(k));
export const secureSet = (k: string, v: string): Promise<void> => (web ? Promise.resolve(globalThis.localStorage?.setItem(k, v)) : SecureStore.setItemAsync(k, v));
export const secureDelete = (k: string): Promise<void> => (web ? Promise.resolve(globalThis.localStorage?.removeItem(k)) : SecureStore.deleteItemAsync(k));
