import { APP } from "./variant";

// PSG brand (the Hub's design tokens): navy, the pale navy tint, square corners. TWS: charcoal and
// brass, from the TWS Hub mockups. Light only, like the mockups.
const PSG = {
  bg: "#F2F4FB", panel: "#FFFFFF", border: "#DDE2F2", text: "#000C3B", muted: "#4A5480",
  header: "#000C3B", headerText: "#FFFFFF", headerSub: "#C9D2F0",
  primary: "#001B7F", onPrimary: "#FFFFFF", tint: "#C9D2F0", chipBg: "#F2F4FB", chipText: "#001B7F",
  warnBg: "#FFF3D6", warnText: "#7A4B00", okBg: "#E3F4E8", okText: "#14532D", danger: "#B42318",
  link: "#001B7F",
};
const TWS = {
  bg: "#F4F1EB", panel: "#FFFFFF", border: "#D8D0C2", text: "#1E1A14", muted: "#5B5248",
  header: "#2F3236", headerText: "#FFFFFF", headerSub: "#D9D3C9",
  primary: "#B8895A", onPrimary: "#1E1A14", tint: "#B8895A", chipBg: "#F6E7CF", chipText: "#6E4512",
  warnBg: "#FFF3D6", warnText: "#7A4B00", okBg: "#E3F4E8", okText: "#14532D", danger: "#B42318",
  link: "#6E4512",
};
export const theme = APP === "tws" ? TWS : PSG;
export type Theme = typeof theme;

export const font = { label: { fontSize: 12, fontWeight: "700" as const, letterSpacing: 2.4, textTransform: "uppercase" as const } };
