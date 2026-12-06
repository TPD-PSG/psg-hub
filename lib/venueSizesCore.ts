// Shared venue directory, part 2 (6 Dec 2026): read the sizes in a venue's tech spec text ("10.5m", "34' 6\"",
// "3200mm") into the directory's number fields. Pure, for the server job and tests.
// Toby's rule: never guess. A value goes in by itself only when the text holds one clear size; anything else
// ("14.50m (wall to wall); 7.25m centre line to each wall") goes on a list for staff, with a suggestion they
// can accept or turn down.

export type Target = "detail" | "dropOff";
export type Measure = "length" | "weight" | "count";
export type SizeField = { field: string; target: Target; section: "stage" | "getin" | "rigging"; label: string; measure: Measure; keys: RegExp[] };

/** Which tech spec lines feed which directory field. Keys are matched with spaces and punctuation removed, lower case. */
export const SIZE_FIELDS: SizeField[] = [
  { field: "stageWidthMm", target: "detail", section: "stage", label: "Stage width", measure: "length", keys: [/^stagewidth/, /^widthwalltowall/] },
  { field: "stageDepthMm", target: "detail", section: "stage", label: "Stage depth", measure: "length", keys: [/^stagedepth/, /^depthtobackwall/] },
  { field: "prosWidthMm", target: "detail", section: "stage", label: "Proscenium width", measure: "length", keys: [/^pros\w*width/] },
  { field: "prosHeightMm", target: "detail", section: "stage", label: "Proscenium height", measure: "length", keys: [/^pros\w*height/] },
  // Prompt side is stage left in UK theatres; OP (opposite prompt) is stage right.
  { field: "wingLeftMm", target: "detail", section: "stage", label: "Wing width stage left", measure: "length", keys: [/^wingwidthps/, /^wingwidthsl/, /^wingwidthstageleft/] },
  { field: "wingRightMm", target: "detail", section: "stage", label: "Wing width stage right", measure: "length", keys: [/^wingwidthop/, /^wingwidthsr/, /^wingwidthstageright/] },
  { field: "gridHeightMm", target: "detail", section: "stage", label: "Grid height", measure: "length", keys: [/^gridheight/, /^heighttogrid/] },
  { field: "flyTowerHeightMm", target: "detail", section: "stage", label: "Fly tower height", measure: "length", keys: [/^flytowerheight/] },
  { field: "flyBars", target: "detail", section: "rigging", label: "Number of bars", measure: "count", keys: [/^numberofbars/] },
  { field: "flyBarLengthMm", target: "detail", section: "rigging", label: "Bar length", measure: "length", keys: [/^barlength/, /^barwidth/] },
  { field: "flyBarSpacingMm", target: "detail", section: "rigging", label: "Bar spacing", measure: "length", keys: [/^barspacing/, /^barcentres/] },
  { field: "flyBarLimitKg", target: "detail", section: "rigging", label: "Bar weight limit", measure: "weight", keys: [/^barcapacity/, /^swl$/, /^barswl/] },
  { field: "dockHeightMm", target: "dropOff", section: "getin", label: "Dock height", measure: "length", keys: [/^dockheight/] },
  { field: "doorWidthMm", target: "dropOff", section: "getin", label: "Get-in door width", measure: "length", keys: [/^accesswidth/, /^doorwidth/, /^dockdoorwidth/] },
  { field: "doorHeightMm", target: "dropOff", section: "getin", label: "Get-in door height", measure: "length", keys: [/^accessheight/, /^doorheight/, /^dockdoorheight/] },
];

export const normKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");

type Hit = { value: number; start: number; end: number };

const LEN_METRIC = /(\d+(?:\.\d+)?)\s*(mm|cm|m|metres?|meters?|mtrs?)(?![a-z])/gi;
// 34' 6", 34ft 6in, 34 feet
const LEN_IMPERIAL = /(\d+(?:\.\d+)?)\s*(?:'|’|ft|feet|foot)(?:\s*(\d+(?:\.\d+)?)\s*(?:"|”|''|in|inch|inches)(?![a-z]))?/gi;
const WEIGHT = /(\d+(?:\.\d+)?)\s*(kg|kgs|kilos?|kilograms?|t|tonnes?|tons?)(?![a-z])/gi;

function hits(text: string, re: RegExp, toValue: (m: RegExpExecArray) => number): Hit[] {
  const out: Hit[] = [];
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) out.push({ value: toValue(m), start: m.index, end: m.index + m[0].length });
  return out;
}

const metricMm = (n: number, unit: string) => {
  const u = unit.toLowerCase();
  return Math.round(u === "mm" ? n : u === "cm" ? n * 10 : n * 1000);
};

function lengthHits(text: string): Hit[] {
  const metric = hits(text, LEN_METRIC, m => metricMm(Number(m[1]), m[2]));
  const imperial = hits(text, LEN_IMPERIAL, m => Math.round((Number(m[1]) * 12 + Number(m[2] ?? 0)) * 25.4));
  // A metric hit inside an imperial one can't happen with these patterns, but drop overlaps to be safe
  const all = [...metric, ...imperial.filter(i => !metric.some(x => i.start < x.end && x.start < i.end))];
  return all.sort((a, b) => a.start - b.start);
}

function weightHits(text: string): Hit[] {
  return hits(text, WEIGHT, m => {
    const u = m[2].toLowerCase();
    return Math.round(Number(m[1]) * (u.startsWith("k") ? 1 : 1000));
  });
}

/** Are these really the same size, e.g. "10.5m (34ft)"? Within 2%. */
const same = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.02;

export type Reading = { value: number; sure: boolean } | null;

/**
 * Read one tech spec line. null = nothing size-like in it (leave it alone).
 * sure = one clear size and no other numbers; otherwise the first size is a suggestion for staff.
 * A bare number counts only when the key says the unit (doorWidthMm "2050", proscWidthM "8.5").
 */
export function readValue(text: string, measure: Measure, key = ""): Reading {
  const t = text.replace(/\s+/g, " ").trim();
  if (!/\d/.test(t)) return null;
  if (measure === "count") {
    const m = /^(\d{1,4})(?:\s*(?:bars?|sets?|lines?|counterweight sets?|cw sets?))?$/i.exec(t);
    if (m) return { value: Number(m[1]), sure: true };
    const first = /\d{1,4}/.exec(t);
    return first ? { value: Number(first[0]), sure: false } : null;
  }
  const found = measure === "length" ? lengthHits(t) : weightHits(t);
  if (!found.length) {
    const bare = /^(\d+(?:\.\d+)?)$/.exec(t);
    const k = key.trim();
    if (bare && measure === "length" && /mm$/i.test(k)) return { value: Math.round(Number(bare[1])), sure: true };
    if (bare && measure === "length" && /M$/.test(k)) return { value: Math.round(Number(bare[1]) * 1000), sure: true };
    if (bare && measure === "weight" && /kg$/i.test(k)) return { value: Math.round(Number(bare[1])), sure: true };
    return { value: NaN, sure: false };
  }
  let rest = t;
  for (const h of [...found].reverse()) rest = rest.slice(0, h.start) + " " + rest.slice(h.end);
  const oneSize = found.every(h => same(h.value, found[0].value));
  return { value: found[0].value, sure: oneSize && !/\d/.test(rest) };
}

export type TechSpecs = Record<string, Record<string, unknown> | undefined>;
export type CheckItem = { field: string; section: string; label: string; text: string; suggest: number | null };
const SOURCE_SECTIONS: Record<SizeField["section"], string[]> = { stage: ["stage"], rigging: ["rigging", "stage"], getin: ["loadIn"] };

/** The tech spec line for a field, if the spec has one with words in it. */
export function specLine(specs: TechSpecs, f: SizeField): { key: string; text: string } | null {
  for (const sec of SOURCE_SECTIONS[f.section]) {
    const fields = specs?.[sec];
    if (!fields || typeof fields !== "object") continue;
    for (const [k, v] of Object.entries(fields)) {
      if (typeof v !== "string" && typeof v !== "number") continue;
      const text = String(v).trim();
      if (text && f.keys.some(re => re.test(normKey(k)))) return { key: k, text };
    }
  }
  return null;
}

/**
 * What to fill and what to ask about for one venue. current = the directory's values now (by field name);
 * a field that already has a value is never touched.
 */
export function readSizes(specs: TechSpecs | null, current: Record<string, unknown>): { fill: { field: string; target: Target; value: number }[]; check: CheckItem[] } {
  const fill: { field: string; target: Target; value: number }[] = [];
  const check: CheckItem[] = [];
  if (!specs) return { fill, check };
  for (const f of SIZE_FIELDS) {
    if (current[f.field] !== null && current[f.field] !== undefined) continue;
    const line = specLine(specs, f);
    if (!line) continue;
    let r = readValue(line.text, f.measure, line.key);
    if (!r) continue;
    // A wing line often gives both sides ("SR/OP 6.50m; SL/PS 4.50m"): suggest the part that names this side
    const side = f.field === "wingLeftMm" ? /\b(SL|PS|stage left|prompt side)\b/i : f.field === "wingRightMm" ? /\b(SR|OP|stage right|opposite prompt)\b/i : null;
    if (side && !r.sure) {
      const other = f.field === "wingLeftMm" ? /\b(SR|OP|stage right|opposite prompt)\b/i : /\b(SL|PS|stage left|prompt side)\b/i;
      // From where this side is named to where the other side is next named
      const at = side.exec(line.text);
      let part: string | null = null;
      if (at) {
        const after = line.text.slice(at.index + at[0].length);
        const next = other.exec(after);
        part = line.text.slice(at.index, at.index + at[0].length + (next ? next.index : after.length));
      }
      const pr = part ? readValue(part, f.measure) : null;
      if (pr && isFinite(pr.value)) r = { value: pr.value, sure: false };
    }
    const ok = isFinite(r.value) && r.value > 0;
    if (r.sure && ok) fill.push({ field: f.field, target: f.target, value: r.value });
    else check.push({ field: f.field, section: f.section, label: f.label, text: line.text.slice(0, 300), suggest: ok ? r.value : null });
  }
  return { fill, check };
}

/** The stored check list. */
export function readCheckList(raw: string | null | undefined): CheckItem[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter(x => x && typeof x.field === "string" && SIZE_FIELDS.some(f => f.field === x.field)) : [];
  } catch { return []; }
}

export const sizeField = (field: string) => SIZE_FIELDS.find(f => f.field === field) ?? null;
