// Kit folders (11 Dec 2026): Flex-style folders for rental kit. Each product sits in its category
// and, optionally, folders inside it ("Moving heads" or "Moving heads / Spots"). Safe for the
// browser and tests: no database here.

const SEP = /\s*(?:\/|›|>|\\)\s*/;
const NO_CATEGORY = "Other";

/** Tidy a typed folder: "moving heads > spots" → "moving heads / spots"; at most 6 deep, 160 characters. */
export function cleanFolder(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const parts = v.split(SEP).map(p => p.replace(/\s+/g, " ").trim().slice(0, 40)).filter(Boolean).slice(0, 6);
  const s = parts.join(" / ").slice(0, 160);
  return s || null;
}

export type KitItem = { id: number; name: string; category: string | null; folder?: string | null };
export type Folder<T> = { key: string; name: string; depth: number; folders: Folder<T>[]; items: T[]; count: number };

/** A product's place in the tree: its category, then each folder inside it. */
export const pathOf = (p: KitItem) => [p.category || NO_CATEGORY, ...(p.folder ? p.folder.split(" / ").filter(Boolean) : [])];

/** Build the folder tree. Categories follow `order` (the usual ones first), then A–Z, Other last;
 *  folders inside are A–Z and come before the loose items, which are A–Z too. */
export function kitTree<T extends KitItem>(items: T[], order: readonly string[] = []): Folder<T>[] {
  const root: Folder<T> = { key: "", name: "", depth: -1, folders: [], items: [], count: 0 };
  for (const it of items) {
    let at = root;
    pathOf(it).forEach((name, d) => {
      const low = name.toLowerCase();
      let f = at.folders.find(x => x.name.toLowerCase() === low);
      if (!f) { f = { key: `${at.key}/${low}`, name, depth: d, folders: [], items: [], count: 0 }; at.folders.push(f); }
      f.count++;
      at = f;
    });
    at.items.push(it);
  }
  const rank = (n: string) => { const i = order.findIndex(o => o.toLowerCase() === n.toLowerCase()); return n === NO_CATEGORY ? 1e6 : i < 0 ? 1e3 : i; };
  const sort = (f: Folder<T>, top: boolean) => {
    f.folders.sort((a, b) => (top ? rank(a.name) - rank(b.name) : 0) || a.name.localeCompare(b.name));
    f.items.sort((a, b) => a.name.localeCompare(b.name));
    f.folders.forEach(x => sort(x, false));
  };
  sort(root, true);
  return root.folders;
}

/** Every folder path in use, for the Kit page's suggestions ("Moving heads", "Moving heads / Spots"). */
export function folderPaths(items: KitItem[], category?: string | null): string[] {
  const out = new Set<string>();
  for (const p of items) {
    if (!p.folder || (category != null && (p.category || "").toLowerCase() !== category.toLowerCase())) continue;
    const parts = p.folder.split(" / ");
    for (let i = 1; i <= parts.length; i++) out.add(parts.slice(0, i).join(" / "));
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}

/** A product's folder key, the same as kitTree's: "/lighting/moving heads/spots". */
export const keyOf = (p: KitItem) => pathOf(p).map(s => `/${s.toLowerCase()}`).join("");
/** Is the product in this folder, or a folder inside it? ("" is all kit.) */
export const inFolder = (p: KitItem, key: string) => !key || keyOf(p) === key || keyOf(p).startsWith(`${key}/`);

/** Products grouped under their full folder name ("Lighting › Moving heads › Spots"), in the tree's
 *  order (categories A–Z, Other last; a folder's own kit before the folders inside it). */
export function byFolder<T extends KitItem>(items: T[]): { label: string; items: T[] }[] {
  const out: { label: string; items: T[] }[] = [];
  const walk = (f: Folder<T>, trail: string[]) => {
    const here = [...trail, f.name];
    if (f.items.length) out.push({ label: here.join(" › "), items: f.items });
    f.folders.forEach(x => walk(x, here));
  };
  kitTree(items).forEach(f => walk(f, []));
  return out;
}
