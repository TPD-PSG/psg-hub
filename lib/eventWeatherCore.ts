// Events stage 3.5 (19 Dec 2026, mock-up "Checklist and weather"): the Met Office forecast for each event day,
// checked against the lowest wind limit on the booked suppliers' certificates. Pure rules, shared with the tests.

/** Met Office significant weather codes, shortened for a table cell. */
const WX: Record<number, string> = {
  0: "Clear", 1: "Sunny", 2: "Partly cloudy", 3: "Partly cloudy", 5: "Mist", 6: "Fog", 7: "Cloudy", 8: "Overcast",
  9: "Showers", 10: "Showers", 11: "Drizzle", 12: "Light rain", 13: "Heavy showers", 14: "Heavy showers", 15: "Heavy rain",
  16: "Sleet showers", 17: "Sleet showers", 18: "Sleet", 19: "Hail showers", 20: "Hail showers", 21: "Hail",
  22: "Snow showers", 23: "Snow showers", 24: "Light snow", 25: "Heavy snow showers", 26: "Heavy snow showers", 27: "Heavy snow",
  28: "Thunder showers", 29: "Thunder showers", 30: "Thunder",
};
const DRY = new Set([0, 1, 2, 3, 7, 8]);
export const WEATHER_STALE_MS = 3 * 3600e3;
export const NEAR_LIMIT = 0.75;

export type WxDay = { date: string; code: number | null; maxC: number | null; windMph: number | null; gustMph: number | null; rainPct: number | null };
export type Saved = { fetchedAt: string; lat: number; lng: number; place: string | null; days: WxDay[]; alerted: string[] };

const mph = (ms: unknown) => (typeof ms === "number" && Number.isFinite(ms) ? Math.round(ms * 2.23694) : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A Met Office "Site Specific" daily reply (GeoJSON) into one row a day. Gusts: the higher of midday and midnight. */
export function readDaily(raw: unknown): { place: string | null; days: WxDay[] } | null {
  const props = (raw as { features?: { properties?: { timeSeries?: unknown[]; location?: { name?: unknown } } }[] } | null)?.features?.[0]?.properties;
  if (!props || !Array.isArray(props.timeSeries)) return null;
  const days: WxDay[] = [];
  for (const t of props.timeSeries as Record<string, unknown>[]) {
    if (typeof t?.time !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(t.time)) continue;
    const gusts = [mph(t.midday10MWindGust), mph(t.midnight10MWindGust)].filter((g): g is number => g != null);
    days.push({
      date: t.time.slice(0, 10),
      code: num(t.daySignificantWeatherCode) ?? num(t.nightSignificantWeatherCode),
      maxC: num(t.dayMaxScreenTemperature),
      windMph: mph(t.midday10MWindSpeed),
      gustMph: gusts.length ? Math.max(...gusts) : null,
      rainPct: num(t.dayProbabilityOfPrecipitation) ?? num(t.nightProbabilityOfPrecipitation),
    });
  }
  return { place: typeof props.location?.name === "string" ? props.location.name : null, days };
}

/** "Sunny, 22°", "Showers, 19°", "Windy, 17°" (dry but gusting 30 mph or more). */
export function forecastLabel(d: WxDay): string {
  const sky = d.code != null && DRY.has(d.code) && (d.gustMph ?? 0) >= 30 ? "Windy" : (d.code != null ? WX[d.code] : null) ?? "Forecast";
  return d.maxC != null ? `${sky}, ${Math.round(d.maxC)}°` : sky;
}

export function windCheck(gustMph: number | null, limitMph: number | null): { label: string; tone: "good" | "warn" | "bad" | "plain" } {
  if (gustMph == null) return { label: "No gust forecast", tone: "plain" };
  if (!limitMph) return { label: "No wind limit on file", tone: "plain" };
  if (gustMph >= limitMph) return { label: "Over limit", tone: "bad" };
  if (gustMph >= limitMph * NEAR_LIMIT) return { label: "Near limit", tone: "warn" };
  return { label: "OK", tone: "good" };
}

/** The event's days that are in the forecast, with the check. */
export function weatherRows(days: WxDay[], eventDays: { day: string; phase: string }[], limitMph: number | null) {
  const byDate = new Map(days.map(d => [d.date, d]));
  return eventDays.flatMap(e => {
    const d = byDate.get(e.day);
    if (!d) return [];
    return [{ day: e.day, phase: e.phase, forecast: forecastLabel(d), gustMph: d.gustMph, gusts: d.gustMph != null ? `${d.gustMph} mph` : "–", rainPct: d.rainPct, check: windCheck(d.gustMph, limitMph) }];
  });
}

export const isStale = (fetchedAt: string | null | undefined, now = Date.now()) => !fetchedAt || now - Date.parse(fetchedAt) > WEATHER_STALE_MS;

export function readSaved(raw: string | null | undefined): Saved | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Saved;
    return s && typeof s.fetchedAt === "string" && Array.isArray(s.days) ? { ...s, alerted: Array.isArray(s.alerted) ? s.alerted : [] } : null;
  } catch { return null; }
}
