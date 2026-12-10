// A job's applicants board (build plan stage 3, board 3, 10 Dec 2026). Same API and checks as the browser.
import { serverApi } from "@/lib/serverApi";
import RecHeader from "../../../RecHeader";
import BoardView from "./BoardView";
import type { RecBoard } from "@/lib/recruitmentBoard";

export const metadata = { title: "Applicants board · Recruitment · PSG Hub" };

export default async function RecBoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const board = await serverApi<RecBoard>(`/api/recruitment/jobs/${Number(id) || 0}/board`);
  return (
    <div className="space-y-5">
      <RecHeader on="/recruitment/jobs" company={null} companies={[]} filter={false} />
      {board && "stages" in board ? <BoardView initial={board} /> : <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That job isn&apos;t there, or it&apos;s for a company you can&apos;t see.</p>}
    </div>
  );
}
