// Shared look for the public crew pages (join form, confirm, private details link): plain, light, phone-first.
import type { CSSProperties } from "react";

export const page: CSSProperties = { minHeight: "100vh", background: "#f4f5f7", color: "#1a1d21", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", paddingBlock: 24, paddingLeft: "max(16px, env(safe-area-inset-left, 0px))", paddingRight: "max(16px, env(safe-area-inset-right, 0px))" };
export const card: CSSProperties = { background: "#fff", border: "1px solid #dfe2e7", borderRadius: 12, padding: 20, maxWidth: 520, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 };
export const label: CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, fontWeight: 600 };
export const input: CSSProperties = { font: "inherit", fontWeight: 400, padding: "10px 12px", border: "1px solid #c9cdd4", borderRadius: 8, background: "#fff", color: "#1a1d21", width: "100%", boxSizing: "border-box" };
export const hint: CSSProperties = { fontSize: 13, color: "#5f626a", fontWeight: 400, margin: 0 };
export const button: CSSProperties = { font: "inherit", fontWeight: 700, padding: "12px 18px", border: "none", borderRadius: 8, background: "#1a1d21", color: "#fff", cursor: "pointer" };
export const errorBox: CSSProperties = { background: "#fdecec", color: "#8a1c1c", padding: "10px 12px", borderRadius: 8, fontSize: 14 };
export const okBox: CSSProperties = { background: "#e8f5ec", color: "#1d5c33", padding: "12px 14px", borderRadius: 8, fontWeight: 600 };
