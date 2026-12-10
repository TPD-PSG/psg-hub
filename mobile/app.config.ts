import type { ExpoConfig } from "expo/config";

// One codebase, two apps (docs/APP_PLAN.md): PSG Hub and TWS Hub. Same sign-in, offline and push;
// each has its own name, icon, colours and tabs. Pick one with APP_VARIANT=psg|tws (psg if unset):
//   npm start          → PSG Hub
//   npm run start:tws  → TWS Hub
const variant = process.env.APP_VARIANT === "tws" ? "tws" : "psg";

const V = {
  psg: {
    name: "PSG Hub", slug: "psg-hub", scheme: "psghub", id: "group.productionsolutions.hub",
    bg: "#000C3B", splashBg: "#FFFFFF", notifyColor: "#001B7F",
    // Each app is its own Expo project (expo.dev › production-solutions-group)
    projectId: "4be23cbd-5876-436a-a6f7-82fcf7435b2b",
  },
  tws: {
    name: "TWS Hub", slug: "tws-hub", scheme: "twshub", id: "group.productionsolutions.tws",
    bg: "#2F3236", splashBg: "#2F3236", notifyColor: "#B8895A",
    projectId: "3e6571ed-0eb3-409d-b204-c925b56e347e",
  },
}[variant];

const config: ExpoConfig = {
  name: V.name,
  slug: V.slug,
  version: "1.0.0",
  orientation: "portrait",
  icon: `./assets/${variant}-icon.png`,
  userInterfaceStyle: "light",
  scheme: V.scheme,
  ios: {
    supportsTablet: false, // phone apps: no iPad screenshots or iPad review needed (they still open on an iPad)
    bundleIdentifier: V.id,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSFaceIDUsageDescription: `${V.name} uses Face ID to unlock without signing in again.`,
    },
  },
  android: {
    package: V.id,
    // Android push needs Firebase's google-services.json: an Expo "file" variable per app (APP_STORES.md step 2)
    ...(process.env[`GOOGLE_SERVICES_${variant.toUpperCase()}`] ? { googleServicesFile: process.env[`GOOGLE_SERVICES_${variant.toUpperCase()}`] } : {}),
    adaptiveIcon: {
      backgroundColor: V.bg,
      foregroundImage: `./assets/${variant}-android-foreground.png`,
      ...(variant === "psg" ? { monochromeImage: "./assets/psg-android-monochrome.png" } : {}),
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-sqlite",
    "expo-image",
    ["expo-local-authentication", { faceIDPermission: `${V.name} uses Face ID to unlock without signing in again.` }],
    ["expo-notifications", { color: V.notifyColor }],
    ["expo-image-picker", {
      cameraPermission: `${V.name} uses the camera to photograph receipts, invoices, certificates and tickets.`,
      photosPermission: `${V.name} lets you choose a photo of a receipt, certificate or ticket.`,
    }],
    ["expo-location", { locationWhenInUsePermission: `${V.name} records where you are when you clock in and out, so the PM can see you were on site. You can still clock in if you say no.` }],
    "expo-document-picker",
    ["expo-camera", { cameraPermission: `${V.name} uses the camera to scan kit barcodes and photograph invoices.`, recordAudioAndroid: false }],
    ["expo-splash-screen", { image: `./assets/${variant}-splash.png`, imageWidth: 220, resizeMode: "contain", backgroundColor: V.splashBg }],
  ],
  extra: {
    variant,
    // Set to use another Hub (e.g. a test server). Unset: the live Hub in store builds, this Mac in development.
    apiUrl: process.env.HUB_URL ?? null,
    ...(V.projectId ? { eas: { projectId: V.projectId } } : {}),
  },
  // The Expo organisation both apps belong to
  owner: "production-solutions-group",
  // Store builds get their build numbers from Expo's build service (eas.json: appVersionSource remote);
  // the version people see is this one.

};

export default config;
