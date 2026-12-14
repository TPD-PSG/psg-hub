// The morning's overdue tasks for one person, as one notice (14 Dec 2026). Goes by email or the
// other ways they've chosen for "Your task is due today or overdue".
export type LateTask = { id: number; title: string; production: string | null; dueDate: Date };

const ukShort = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });

/** One task: as before, linking to it. Several: a count, the oldest first (up to 8 by name). */
export function overdueSummary(tasks: LateTask[], now: Date): { title: string; body: string | undefined; link: string } {
  const sorted = [...tasks].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  if (sorted.length === 1) {
    const t = sorted[0];
    return { title: `Task overdue: ${t.title}`.slice(0, 200), body: [t.production, `due ${ukShort(t.dueDate)}`].filter(Boolean).join(" · "), link: `/tasks?highlight=${t.id}` };
  }
  const lines = sorted.slice(0, 8).map(t => `• ${t.title}${t.production ? ` (${t.production})` : ""}, due ${ukShort(t.dueDate)}`);
  if (sorted.length > 8) lines.push(`…and ${sorted.length - 8} more`);
  const oldest = Math.floor((now.getTime() - sorted[0].dueDate.getTime()) / 86_400_000);
  return {
    title: `${sorted.length} overdue tasks${oldest >= 7 ? `, the oldest ${oldest} days late` : ""}`,
    body: lines.join("\n"),
    link: "/tasks?filter=overdue",
  };
}
