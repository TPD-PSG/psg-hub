import Constants from "expo-constants";

// Which app this is: PSG Hub or TWS Hub (app.config.ts, APP_VARIANT). Same code, own look and tabs.
export type AppName = "psg" | "tws";
export const APP: AppName = Constants.expoConfig?.extra?.variant === "tws" ? "tws" : "psg";
export const APP_NAME = APP === "tws" ? "TWS Hub" : "PSG Hub";
