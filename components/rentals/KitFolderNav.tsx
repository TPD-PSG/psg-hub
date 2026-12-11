"use client";
// The Kit page's folders down the side (11 Dec 2026), like Flex's Inventory panel: every category and
// the folders inside it, each with how many products it holds. Clicking a folder shows its kit (and
// everything in the folders inside it) and opens it to show those folders.
import { useMemo, useState } from "react";
import { muted } from "@/lib/twsUi";
import { kitTree, type Folder, type KitItem } from "@/lib/kitFolders";

export default function KitFolderNav<T extends KitItem>({ items, selected, onSelect }: { items: T[]; selected: string; onSelect: (key: string) => void }) {
  const tree = useMemo(() => kitTree(items), [items]);
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  // A selected folder's parents are always open, so you can see where you are
  const isOpen = (k: string) => openKeys.has(k) || (selected !== "" && selected.startsWith(`${k}/`));
  const pick = (f: Folder<T>) => {
    if (selected === f.key) setOpenKeys(s => { const n = new Set(s); if (n.has(f.key)) n.delete(f.key); else n.add(f.key); return n; });
    else { onSelect(f.key); setOpenKeys(s => new Set(s).add(f.key)); }
  };
  const rowStyle = (on: boolean): React.CSSProperties => (on ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" } : {});

  const node = (f: Folder<T>): React.ReactNode => {
    const open = isOpen(f.key), on = selected === f.key, kids = f.folders.length > 0;
    return (
      <li key={f.key}>
        <div className="flex items-center" style={rowStyle(on)}>
          <button type="button" aria-label={open ? `Close ${f.name}` : `Open ${f.name}`} aria-expanded={open} disabled={!kids}
            onClick={() => setOpenKeys(s => { const n = new Set(s); if (n.has(f.key)) n.delete(f.key); else n.add(f.key); return n; })}
            className="w-6 h-8 shrink-0 text-xs" style={{ marginLeft: f.depth * 14, opacity: kids ? 1 : 0 }}>{open ? "▾" : "▸"}</button>
          <button type="button" aria-current={on ? "true" : undefined} onClick={() => pick(f)}
            className="flex-1 min-w-0 flex items-center gap-1.5 py-1.5 pr-2 text-sm text-left" style={{ fontWeight: f.depth === 0 ? 700 : 500 }}>
            <span aria-hidden="true">📁</span><span className="flex-1 min-w-0 truncate">{f.name}</span>
            <span className="text-xs font-normal" style={on ? undefined : muted}>{f.count}</span>
          </button>
        </div>
        {open && kids && <ul>{f.folders.map(node)}</ul>}
      </li>
    );
  };

  return (
    <nav aria-label="Kit folders" className="flex flex-col gap-1 min-w-0">
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-sm font-bold">Folders</span>
        {openKeys.size > 0 && <button type="button" className="text-xs font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setOpenKeys(new Set())}>Close all</button>}
      </div>
      <ul className="flex flex-col overflow-auto" style={{ maxHeight: "calc(100vh - 10rem)" }}>
        <li>
          <button type="button" aria-current={selected === "" ? "true" : undefined} onClick={() => onSelect("")}
            className="w-full flex items-center gap-1.5 py-1.5 pl-6 pr-2 text-sm font-bold text-left" style={rowStyle(selected === "")}>
            <span className="flex-1">All kit</span><span className="text-xs font-normal" style={selected === "" ? undefined : muted}>{items.length}</span>
          </button>
        </li>
        {tree.map(node)}
      </ul>
    </nav>
  );
}
