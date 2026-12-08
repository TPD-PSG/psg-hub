// Venue documents from the SharePoint venue library (8 Dec 2026, Toby: OneDrive → Hub only, matched by
// name then confirmed). The rules, with no server imports, so the pages and the tests share them.
//
// The library: "1 VENUE INFORMATION" › country › type ("1. REGIONAL THEATRES") › the venue's folder, with
// subfolders of its own ("1. Plans and Load Information"…). An "OLD DO NOT USE" tree is skipped.

/** Folders whose name starts like this (and everything in them) are left out. */
export const SKIP_FOLDER = /^(old\b|archive\b|_)|do not use/i;

/** How deep below the shared folder venue folders are looked for. */
export const INDEX_DEPTH = 4;
/** A file bigger than this isn't copied (it stays in OneDrive, listed with a link). */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** At most this many files are copied for one venue. */
export const MAX_FILES = 300;
/** A venue's files are checked again after this many hours by the background run (every 30 minutes, Toby
 * 8 Dec; 25 minutes so a venue synced at the last run is due again at the next). */
export const SYNC_EVERY_HOURS = 25 / 60;

/** The id Graph uses for a sharing link: "u!" + the link in unpadded base64url. */
export function shareIdFor(link: string): string {
  const b64 = typeof Buffer !== "undefined" ? Buffer.from(link, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(link)));
  return "u!" + b64.replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-");
}

/** A SharePoint or OneDrive sharing link (what Copy link gives). */
export const isShareLink = (v: unknown): v is string =>
  typeof v === "string" && /^https:\/\/[a-z0-9-]+(-my)?\.sharepoint\.com\/\S+$/i.test(v.trim()) && v.trim().length <= 600;

const WORDS_TO_DROP = new Set(["the", "theatre", "theater", "royal", "and", "of", "at", "atg", "venue", "hall", "centre", "center", "playhouse"]);

/**
 * A name reduced for matching: no numbering ("17. "), brackets, punctuation or case, and without the
 * words most venue names share, so "RICHMOND THEATRE (ATG)" and "17. Richmond Theatre" are both "richmond".
 */
export function matchKey(name: string): string {
  const words = name.toLowerCase()
    .replace(/^\s*\d+[.)]?\s*/, "")
    .replace(/\(([^)]*)\)/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ").filter(Boolean);
  const kept = words.filter(w => !WORDS_TO_DROP.has(w));
  // "The Theatre Royal" is all common words: keep them, bar "the", so it still matches "Theatre Royal"
  return (kept.length ? kept : words.filter(w => w !== "the")).join(" ");
}

export type FolderLite = { itemId: string; name: string; path: string; depth: number };

/**
 * How well a folder's name fits a venue (its name or any of its other names): 3 the same once tidied,
 * 2 when one is the start of the other ("York Grand Opera House" / "York"), 1 when every word of the
 * shorter is in the longer; 0 no match.
 */
export function matchScore(names: string[], folderName: string): number {
  const f = matchKey(folderName);
  if (!f) return 0;
  let best = 0;
  for (const n of names) {
    const v = matchKey(n);
    if (!v) continue;
    if (v === f) return 3;
    if (v.startsWith(f + " ") || f.startsWith(v + " ")) best = Math.max(best, 2);
    else {
      const [short, long] = v.length <= f.length ? [v, f] : [f, v];
      const lw = new Set(long.split(" "));
      if (short.split(" ").every(w => lw.has(w)) && short.length >= 4) best = Math.max(best, 1);
    }
  }
  return best;
}

/** A venue's names to match on: its name and its other names (one a line). */
export const venueNames = (v: { name: string; aliases?: string | null }) =>
  [v.name, ...(v.aliases ?? "").split("\n").map(x => x.trim()).filter(Boolean)];

/**
 * The best folder for a venue, if one stands out: the highest score, and no other folder as good (two
 * "Grand Theatre" folders suggest neither). Deeper folders win a tie with their parents' names.
 */
export function bestFolder<F extends FolderLite>(v: { name: string; aliases?: string | null }, folders: F[], taken?: Set<string>): { folder: F; score: number } | null {
  const names = venueNames(v);
  let best: { folder: F; score: number } | null = null, tie = false;
  for (const f of folders) {
    if (taken?.has(f.itemId)) continue;
    const score = matchScore(names, f.name);
    if (!score) continue;
    if (!best || score > best.score || (score === best.score && f.depth > best.folder.depth)) { best = { folder: f, score }; tie = false; }
    else if (score === best.score && f.depth === best.folder.depth) tie = true;
  }
  return best && !tie ? best : null;
}

/** What a copied file is, from its name and subfolder: a ground plan, a section, a dressing room plan or other. */
export function guessKind(name: string, folder?: string | null): string {
  const t = `${folder ?? ""} ${name}`.toLowerCase();
  if (/dressing/.test(t)) return "dressing_rooms";
  if (/\bsection\b/.test(t)) return "section";
  if (/ground ?plan|\bplan\b|\bgp\b/.test(t) && !/load|access|evac|fire/.test(name.toLowerCase())) return "ground_plan";
  if (/get.?in|load.?in|dock/.test(t) && /\.(jpe?g|png|heic|webp)$/i.test(name)) return "get_in_photo";
  return "other";
}

/** A file's type from its name, for files OneDrive doesn't say. */
export function mimeFor(name: string, given?: string | null): string {
  if (given && given !== "application/octet-stream") return given;
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return ({ pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", dwg: "image/vnd.dwg", dxf: "image/vnd.dxf",
    doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    zip: "application/zip", mp4: "video/mp4", mov: "video/quicktime", txt: "text/plain", csv: "text/csv" } as Record<string, string>)[ext] ?? "application/octet-stream";
}

/** "UK › 1. REGIONAL THEATRES › Richmond Theatre" */
export const joinPath = (parts: string[]) => parts.filter(Boolean).join(" › ");
