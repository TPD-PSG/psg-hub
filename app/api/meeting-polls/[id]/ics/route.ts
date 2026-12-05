// A confirmed meeting poll's calendar file (.ics), for the organiser, Hub people invited and admins.
import { askViewer } from "@/lib/askData";
import { canOpenPoll, icsFor, loadPoll } from "@/lib/meetingPolls";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await askViewer();
  if (!v) return new Response("Unauthorized", { status: 401 });
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await loadPoll({ id }) : null;
  const ics = p && (await canOpenPoll(p, v)) && p.status === "confirmed" ? icsFor(p) : null;
  if (!ics) return new Response("Not found", { status: 404 });
  const file = `${p!.title.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "meeting"}.ics`;
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" } });
}
