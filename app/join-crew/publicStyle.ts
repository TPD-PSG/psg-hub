// Shared look for the public crew pages (join forms, confirm, private details link), phone-first.
// PSG brand (8 Dec 2026, same as the meeting poll link): navy page, white card with a blue top strip,
// square corners, Montserrat with Josefin Sans labels. The page wraps itself in brandFonts.
import type { CSSProperties } from "react";
import { nlBody, nlCaps } from "@/lib/nlFonts";

export const NAVY = "#000c3b", BLUE = "#2b3ba8", PALE = "#c9d2f0", LINE = "#d5dbf0", MUTED = "#4a5280";
export const FONT = "var(--nl-font-body, Montserrat), system-ui, -apple-system, Segoe UI, sans-serif";
export const CAPS = "var(--nl-font-caps, 'Josefin Sans'), var(--nl-font-body, Montserrat), sans-serif";
/** Put on a wrapper round the page so the brand fonts load (served by the Hub itself). */
export const brandFonts = `${nlBody.variable} ${nlCaps.variable}`;

export const page: CSSProperties = { minHeight: "100vh", background: NAVY, color: NAVY, fontFamily: FONT, paddingBlock: "24px 40px", paddingLeft: "max(16px, env(safe-area-inset-left, 0px))", paddingRight: "max(16px, env(safe-area-inset-right, 0px))" };
export const card: CSSProperties = { background: "#fff", borderTop: `6px solid ${BLUE}`, borderRadius: 0, padding: 20, maxWidth: 520, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 };
export const logo: CSSProperties = { height: 36, width: "auto", alignSelf: "flex-start" };
export const kicker: CSSProperties = { fontSize: 12, letterSpacing: "0.2em", textTransform: "uppercase", color: BLUE, fontFamily: CAPS, fontWeight: 700, margin: 0 };
export const title: CSSProperties = { fontSize: 24, lineHeight: 1.2, margin: 0, fontWeight: 800, textWrap: "balance" };
export const label: CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, fontWeight: 700 };
export const input: CSSProperties = { font: "inherit", fontSize: 16, fontWeight: 400, padding: "10px 12px", border: `1px solid ${LINE}`, borderRadius: 0, background: "#fff", color: NAVY, width: "100%", boxSizing: "border-box" };
export const hint: CSSProperties = { fontSize: 13, color: MUTED, fontWeight: 400, margin: 0 };
export const button: CSSProperties = { font: "inherit", fontWeight: 700, padding: "12px 18px", border: `2px solid ${NAVY}`, borderRadius: 0, background: NAVY, color: "#fff", cursor: "pointer" };
export const group: CSSProperties = { border: `1px solid ${LINE}`, borderRadius: 0, padding: "8px 10px" };
export const link: CSSProperties = { color: BLUE, fontWeight: 600 };
export const errorBox: CSSProperties = { background: "#fde8e6", color: "#8a1c12", borderLeft: "4px solid #b42318", padding: "10px 12px", borderRadius: 0, fontSize: 14 };
export const okBox: CSSProperties = { background: "#eef1fb", color: NAVY, borderLeft: `4px solid ${BLUE}`, padding: "12px 14px", borderRadius: 0, fontWeight: 600 };
