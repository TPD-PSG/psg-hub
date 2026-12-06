// Text that reads well on any background colour (6 Dec 2026): dark or white, whichever has more
// contrast (WCAG), so a mid-tone like tan gets dark text rather than faint white. No database, so the
// browser can use it (e.g. company cards on Home, coloured by each company's own colour).
const DARK = "#0a193d", LIGHT = "#ffffff";

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** A "#rrggbb" colour, or null if it isn't one. */
export function cleanHex(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return `#${s.slice(1).split("").map(c => c + c).join("")}`.toLowerCase();
  return null;
}

/** Dark ink or white, whichever reads better on this background. */
export function inkOn(bg: string): typeof DARK | typeof LIGHT {
  const hex = cleanHex(bg);
  if (!hex) return LIGHT;
  const L = lum(hex);
  return ratio(L, lum(DARK)) >= ratio(L, lum(LIGHT)) ? DARK : LIGHT;
}

/** A slightly darker (or, on dark colours, lighter) shade for an edge, so a card still has a rim. */
export function edgeOf(bg: string): string {
  const hex = cleanHex(bg);
  if (!hex) return "rgba(255,255,255,0.15)";
  const dark = inkOn(hex) === LIGHT;
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).map(v => Math.round(dark ? v + (255 - v) * 0.25 : v * 0.8));
  return `#${c.map(v => v.toString(16).padStart(2, "0")).join("")}`;
}
