// Job boards and keeping rules (build plan stage 6, 10 Dec 2026): the Indeed and LinkedIn feed
// addresses, each company's LinkedIn page id, and how long applicants' details are kept.
import RecHeader from "../RecHeader";
import BoardsView from "./BoardsView";

export const metadata = { title: "Job boards · Recruitment · PSG Hub" };

export default function RecBoardsPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <RecHeader on="/recruitment/boards" company={null} companies={[]} filter={false} />
      <BoardsView />
    </div>
  );
}
