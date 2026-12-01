"use client";
// A character count under a text box: shows once the text gets near its limit, and turns red past
// it, so long writing isn't lost when it's saved (roadmap, 1 Dec 2026).
export default function CharCount({ value, max, id }: { value: string; max: number; id?: string }) {
  const n = value.trim().length;
  if (n < max * 0.8) return null;
  const over = n > max;
  return (
    <span id={id} className="text-xs" aria-live="polite" style={{ color: over ? "var(--tws-bad-ink, #f87171)" : "var(--tws-muted, var(--psg-muted))", fontWeight: over ? 700 : 400 }}>
      {n.toLocaleString("en-GB")} / {max.toLocaleString("en-GB")} characters{over ? `: ${(n - max).toLocaleString("en-GB")} too many to save` : ""}
    </span>
  );
}
