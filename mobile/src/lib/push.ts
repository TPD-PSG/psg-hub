import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { api } from "./api";

// What shows in someone's Hub notifications also pops up on their phone (the Hub sends it; they
// choose which in Me › Notifications). Shown while the app is open too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: true, shouldShowBanner: true, shouldShowList: true }),
});

export type PushState = "on" | "off" | "unavailable";

/** Ask for permission (once) and tell the Hub where to send this phone's notifications. */
export async function registerForPush(): Promise<PushState> {
  if (!Device.isDevice) return "unavailable"; // simulators can't get push
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", { name: "Offers, changes and pay", importance: AndroidImportance.MAX });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return "off";
  // Set once the app is linked to Expo's build service (eas init): until then, no push.
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return "unavailable";
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api("/api/app/v1/push-token", { json: { token: data } });
    return "on";
  } catch {
    return "unavailable";
  }
}

export async function pushState(): Promise<PushState> {
  if (!Device.isDevice) return "unavailable";
  const { status } = await Notifications.getPermissionsAsync();
  return status === "granted" ? "on" : "off";
}
