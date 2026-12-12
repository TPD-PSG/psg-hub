// The address a request really came from (round 5 audit, 13 Dec 2026). Railway's edge puts the caller's
// address in X-Real-IP and adds it to the end of X-Forwarded-For; anything earlier in X-Forwarded-For is
// whatever the caller sent, so taking the first entry let a script pick a new address on every request
// and walk past the limits on public forms.
export function clientIp(h: { get(name: string): string | null }): string {
  return h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown";
}
