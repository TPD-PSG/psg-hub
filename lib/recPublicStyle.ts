// Recruitment's public pages (interview booking, offer, new starter form, references): PSG navy page,
// white card, square corners, Montserrat with Josefin Sans labels. Made for a phone.
import type { CSSProperties } from "react";

export const NAVY = "#000c3b", BLUE = "#2b3ba8", LINE = "#d5dbf0", MUTED = "#4a5280", TINT = "#eef1fb", BAD = "#b42318";
export const FONT = "var(--nl-font-body, Montserrat), system-ui, -apple-system, Segoe UI, sans-serif";
export const CAPS = "var(--nl-font-caps, 'Josefin Sans'), var(--nl-font-body, Montserrat), sans-serif";
export const page: CSSProperties = { minHeight: "100vh", background: NAVY, color: NAVY, fontFamily: FONT, padding: "24px max(16px, env(safe-area-inset-left, 0px)) 40px" };
export const card = (w = 640): CSSProperties => ({ background: "#fff", borderTop: `6px solid ${BLUE}`, padding: 20, maxWidth: w, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 });
export const label: CSSProperties = { fontFamily: CAPS, fontSize: 12, letterSpacing: "0.12em", textTransform: "uppercase", color: MUTED };
export const input: CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, borderRadius: 0, border: `1px solid ${LINE}`, background: "#fff", color: NAVY, fontFamily: FONT };
export const button = (off = false): CSSProperties => ({ background: NAVY, color: "#fff", border: 0, padding: "14px 18px", fontSize: 16, fontWeight: 700, fontFamily: FONT, cursor: off ? "default" : "pointer", opacity: off ? 0.6 : 1 });
export const doc: CSSProperties = { whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.55, background: TINT, padding: 14, maxHeight: 420, overflowY: "auto" };
