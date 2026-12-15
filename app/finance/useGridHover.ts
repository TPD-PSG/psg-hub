"use client";
// Projections grids (15 Dec 2026, Toby: "a bit hard to keep track of each cell"): the week under the mouse
// is lit all the way down the grid, its date in the header too. The row (and its name on the left) is lit by
// CSS, with the faint lines between cells (globals.css, .proj-grid). Use: <table ref={useGridHover()}>.
import { useCallback } from "react";

/** Each cell's column, counting spans (a cell spanning several columns isn't in any column's list). */
function layout(t: HTMLTableElement) {
  const cols: HTMLTableCellElement[][] = [];
  const where = new Map<HTMLTableCellElement, number>();
  const covered: number[] = []; // rows still covered from above, by column
  for (const r of Array.from(t.rows)) {
    let c = 0;
    for (const cell of Array.from(r.cells)) {
      while ((covered[c] ?? 0) > 0) c++;
      where.set(cell, c);
      if (cell.colSpan === 1) (cols[c] ??= []).push(cell);
      for (let k = 0; k < cell.colSpan; k++) covered[c + k] = cell.rowSpan;
      c += cell.colSpan;
    }
    for (let k = 0; k < covered.length; k++) if (covered[k]) covered[k]--;
  }
  return { cols, where };
}

export function useGridHover() {
  return useCallback((t: HTMLTableElement | null) => {
    if (!t) return;
    let lit: HTMLTableCellElement[] = [];
    let last: Element | null = null;
    const clear = () => { for (const c of lit) c.classList.remove("proj-col"); lit = []; last = null; };
    const over = (e: MouseEvent) => {
      const cell = (e.target as Element | null)?.closest?.("td,th") as HTMLTableCellElement | null;
      if (!cell || cell === last || !t.contains(cell)) return;
      clear();
      last = cell;
      const { cols, where } = layout(t);
      const c = where.get(cell);
      // the names column and the Year column light only the row
      if (c == null || cell.colSpan !== 1 || c === 0 || cell.closest("tr")?.cells[0] === cell) return;
      lit = cols[c] ?? [];
      for (const x of lit) x.classList.add("proj-col");
    };
    t.addEventListener("mouseover", over);
    t.addEventListener("mouseleave", clear);
    return () => { t.removeEventListener("mouseover", over); t.removeEventListener("mouseleave", clear); clear(); };
  }, []);
}
