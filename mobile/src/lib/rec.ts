// Recruitment on the phone (stage 7m). The home comes from /api/staff-app/recruitment (open jobs with
// counts, my tasks), a job's board from ?job=ID, an applicant from the Hub's /api/recruitment/applicants/[id].
type Tone = "good" | "warn" | "bad" | "none";

export type RecHome = {
  jobs: { id: number; title: string; company: string; code: string; location: string | null; state: { label: string; tone: Tone }; closingDate: string | null; hiringManager: string | null; numberToHire: number; mine: boolean; active: number; fresh: number }[];
  tasks: { id: number; title: string; dueAt: string | null; applicantId: number; name: string; job: string }[];
};

export type Stage = { key: string; label: string; on: boolean; fixed: boolean };
export type BoardApplicant = { id: number; name: string; email: string; source: string; stage: string; status: string; consent: string; at: string; stageAt: string; reason: string | null; cvId: number | null };
export type RecBoard = {
  job: { id: number; title: string; code: string; company: string; status: string; numberToHire: number; closingDate: string | null };
  stages: Stage[]; applicants: BoardApplicant[]; reasons: string[];
  emails: Record<string, string>; scorecards: string[];
};

export type Card = { id: number; who: string | null; mine: boolean; ratings: { c: string; s: number }[]; overall: number; recommend: string; note: string | null; at: string };
export type Applicant = {
  id: number; name: string; email: string; phone: string | null; address: string | null; portfolio: string | null; answers: { q: string; a: string }[];
  source: string; consent: string; stage: string; stageLabel: string; status: string; statusLabel: string; reason: string | null; at: string; stageAt: string;
  experience: { role: string; company: string; from: string; to: string; note: string }[];
  job: { id: number; title: string; company: string; stages: Stage[]; criteria: string[]; team: { id: number; name: string | null }[] };
  files: { id: number; kind: string; name: string; mime: string; size: number }[];
  comments: { id: number; who: string | null; mine: boolean; text: string; at: string }[];
  tasks: { id: number; title: string; dueAt: string | null; assignee: string | null; assigneeId: number | null; done: boolean }[];
  interviews: { id: number; stage: string; title: string; lengthMins: number; where: string; whereText: string | null; onlineUrl: string | null; interviewers: (string | null)[]; status: string; startAt: string | null; line: string | null; slots: string[] }[];
  scores: { stage: string; label: string; count: number; mine: Card | null; others: Card[] | null }[];
  myStageScored: boolean;
  log: { at: string; who: string | null; kind: string; text: string }[];
  recommend: Record<string, string>;
};

export const recHomeKey = "rec-home";
export const recBoardKey = (job: string | number) => `rec-board-${job}`;
export const recApplicantKey = (id: string | number) => `rec-applicant-${id}`;

export const toneOf = (t: Tone): "ok" | "warn" | "danger" | "plain" => (t === "good" ? "ok" : t === "warn" ? "warn" : t === "bad" ? "danger" : "plain");
export const STATUS_TONE: Record<string, "ok" | "warn" | "danger" | "plain"> = { active: "plain", hired: "ok", disqualified: "danger", withdrawn: "warn" };
