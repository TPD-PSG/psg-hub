"use client";

// One build in the space's own look: stage band, parts of the build (who, when, planned hours),
// days logged, collection or delivery, drawings and files, and (for those who see money) the
// quote against actual cost. Uses the same APIs as the Hub's job page.
// This file is the shell: state shared across panels, and the layout. Each card is in its own file here.
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import type { SpaceTheme } from "@/lib/spaces";
import type { JobDetail } from "@/app/jobs/[id]/JobView";
import BuildChecklist, { type Check } from "@/components/BuildChecklist";
import BuildDesign, { type JobContactRow, type JobFileRow } from "@/components/BuildDesign";
import DrawingRegister, { type DrawingRow, type Blocker } from "@/components/DrawingRegister";
import Variations, { type VariationRow } from "@/components/Variations";
import SetStorage, { type StorageData } from "@/components/SetStorage";
import FrCertificates, { type CertRow } from "@/components/FrCertificates";
import { card, h2, muted } from "@/lib/twsUi";
import type { PartRow, Option, JobPhoto, JobMaterials } from "./spaceJobTypes";
import JobHeader from "./JobHeader";
import StagePanel from "./StagePanel";
import StaffingPanel from "./StaffingPanel";
import SamplingPanel from "./SamplingPanel";
import PieceWorkPanel from "@/components/pieces/PieceWorkPanel";
import FinalApprovalPanel from "@/components/pieces/FinalApprovalPanel";
import PackagedPanel from "@/components/pieces/PackagedPanel";
import FinishedPanel from "@/components/pieces/FinishedPanel";
import DeliveryPanel from "@/components/pieces/DeliveryPanel";
import RecapPanel from "@/components/pieces/RecapPanel";
import type { BuildStage } from "@/lib/buildStages";
import type { StageRow } from "@/lib/jobStages";
import QuoteVsActual from "./QuoteVsActual";
import BillingPanel from "./BillingPanel";
import JobMaterialsPanel from "./JobMaterialsPanel";
import JobPartsPanel from "./JobPartsPanel";
import DaysLoggedPanel from "./DaysLoggedPanel";
import CollectionPanel from "./CollectionPanel";
import BuildPhotosPanel from "./BuildPhotosPanel";
import DrawingsFilesPanel from "./DrawingsFilesPanel";

export type { PartRow, JobPhoto, JobMaterials } from "./spaceJobTypes";

export default function SpaceJob({ space, initial, seeMoney, initialParts, people, productions, me, initialMaterials, initialPhotos, initialChecks, initialContacts, initialFiles, initialDrawings, initialVariations = [], initialStorage = null, initialCerts = [], initialStages = [], stage, recap }: {
  space: SpaceTheme; initial: JobDetail; seeMoney: boolean; initialParts: PartRow[]; people: Option[]; productions: Option[]; me: { id: number; isAdmin: boolean }; initialMaterials: JobMaterials; initialPhotos: JobPhoto[]; initialChecks: Check[]; initialContacts: JobContactRow[]; initialFiles: JobFileRow[]; initialDrawings: { drawings: DrawingRow[]; blockers: Blocker[]; overrides?: { id: number; text: string; createdAt: string }[] };
  initialVariations?: VariationRow[];
  initialStorage?: StorageData | null;
  initialCerts?: CertRow[];
  initialStages?: StageRow[];
  /** On a stage page: that stage (its panel on top, and only its own panels below) */
  stage?: BuildStage;
  /** The Recap tab: the end of build recap on its own */
  recap?: boolean;
}) {
  const [stages, setStages] = useState(initialStages);
  const [blockers, setBlockers] = useState(initialDrawings.blockers);
  const [checks, setChecks] = useState(initialChecks);
  const [job, setJob] = useState(initial);
  const [parts, setParts] = useState(initialParts);
  const [busy, setBusy] = useState(false);
  const base = `/spaces/${space.slug}`;

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    let res: Response;
    // A dropped connection clears busy and says so, rather than leaving the buttons stuck.
    try { res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); return null; }
    finally { setBusy(false); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { await alertDialog(data.error ?? "That didn't work"); return null; }
    return data;
  }
  const reload = async () => { const d = await fetch(`/api/jobs/${job.id}`).then(r => (r.ok ? r.json() : null)).catch(() => null); if (d?.job) setJob(d.job); };

  const f = job.figures;
  // A stage page shows the panels for that stage's work; the overview shows them all
  const show = (panel: Panel) => !stage || STAGE_PANELS[stage].includes(panel);
  const onStages = (s: StageRow[]) => { setStages(s); reload(); };
  // Staffing changes whether the Staffing stage can be marked complete
  const refreshStages = async () => { const r = await fetch(`/api/jobs/${job.id}/stages`).catch(() => null); if (r?.ok) setStages((await r.json()).stages); };

  return (
    <>
      <JobHeader space={space} base={base} job={job} setJob={setJob} blockers={blockers} initialContacts={initialContacts} stages={stages} current={stage} people={people} recap={recap} />

      {recap ? (
        <div className="px-4 sm:px-10 pt-6 pb-10 max-w-4xl min-w-0"><RecapPanel jobId={job.id} libraryHref={`${base}/lessons`} /></div>
      ) : (

      <div className="px-4 sm:px-10 pt-6 pb-10 grid gap-6 lg:grid-cols-3 items-start">
        {stage && stages.length > 0 && <div className="lg:col-span-3 min-w-0"><StagePanel key={stage} jobId={job.id} base={`${base}/jobs/${job.id}`} stage={stage} stages={stages} onStages={onStages} /></div>}
        <div className="lg:col-span-2 flex flex-col gap-6 min-w-0">
          {/* Quote vs actual */}
          {show("money") && seeMoney && f && <QuoteVsActual space={space} jobId={initial.id} job={job} f={f} busy={busy} />}

          {/* Invoicing the client (12 Dec 2026): workshop managers flag the build's invoices to Finance */}
          {show("billing") && job.jobType === "workshop" && <BillingPanel jobId={job.id} />}

          {show("variations") && seeMoney && <Variations jobId={job.id} entityId={space.id} isAdmin={me.isAdmin} hasClient={!!job.client} initial={initialVariations} onChange={reload} />}

          {/* Staffing: heads and staff per department, booked or not */}
          {show("staffing") && <StaffingPanel key={stages.find(s => s.stage === "staffing")?.status} jobId={job.id} slug={space.slug} onChange={refreshStages} />}

          {/* Scenic samples: rounds with the designer, approved samples per piece */}
          {show("sampling") && <SamplingPanel jobId={job.id} onChange={refreshStages} />}

          {/* Each piece's carpentry, fabrication and prop making; then its scenic finish */}
          {show("pieceBuild") && <PieceWorkPanel jobId={job.id} stage="build" onChange={refreshStages} />}
          {show("pieceScenic") && <PieceWorkPanel jobId={job.id} stage="scenic" onChange={refreshStages} />}
          {show("finalApproval") && <FinalApprovalPanel jobId={job.id} onChange={refreshStages} />}
          {show("packaged") && <PackagedPanel jobId={job.id} labelsBase={`${base}/jobs/${job.id}/labels`} onChange={refreshStages} />}
          {show("finished") && <FinishedPanel jobId={job.id} onChange={refreshStages} />}
          {show("delivery") && <DeliveryPanel jobId={job.id} />}

          {/* Drawings for client sign-off (the build gate) */}
          {show("drawings") && <DrawingRegister jobId={initial.id} initial={initialDrawings} isAdmin={me.isAdmin} onBlockers={setBlockers} />}

          {/* Design & contacts: the designer, drawings and model box */}
          {show("design") && <BuildDesign jobId={initial.id} initialContacts={initialContacts} initialFiles={initialFiles} me={me} />}

          {/* Materials & purchase orders */}
          {show("materials") && <JobMaterialsPanel space={space} base={base} jobId={job.id} parts={parts} setParts={setParts} initialMaterials={initialMaterials} seeMoney={seeMoney} busy={busy} setBusy={setBusy} call={call} reload={reload} />}

          {/* Parts */}
          {show("parts") && <JobPartsPanel space={space} base={base} job={job} parts={parts} setParts={setParts} people={people} seeMoney={seeMoney} me={me} busy={busy} call={call} />}

          {/* Days logged */}
          {show("days") && <DaysLoggedPanel job={job} me={me} busy={busy} call={call} reload={reload} />}
        </div>

        <div className="flex flex-col gap-6 min-w-0">
          {/* Collection / delivery */}
          {show("collection") && <CollectionPanel space={space} job={job} setJob={setJob} parts={parts} productions={productions} checks={checks} setChecks={setChecks} busy={busy} call={call} />}

          {/* Snags & tasks */}
          {show("snags") && <section style={card} className="flex flex-col gap-2.5" aria-label="Snags and tasks">
            <h2 style={h2}>Snags &amp; tasks <span className="text-sm font-medium" style={muted}>{checks.filter(c => c.kind === "snag").length ? `${checks.filter(c => c.kind === "snag" && c.done).length}/${checks.filter(c => c.kind === "snag").length}` : ""}</span></h2>
            <BuildChecklist jobId={job.id} kind="snag" checks={checks} onChange={setChecks} placeholder="e.g. Trial fit of flats before paint" />
          </section>}

          {/* Build photos */}
          {show("photos") && <BuildPhotosPanel jobId={initial.id} job={job} base={base} me={me} initialPhotos={initialPhotos} />}

          {show("certs") && <FrCertificates jobId={job.id} initial={initialCerts} />}

          {show("storage") && initialStorage && <SetStorage slug={space.slug} base={`/spaces/${space.slug}`} jobId={job.id} initial={initialStorage} />}

          {/* Drawings & files */}
          {show("files") && <DrawingsFilesPanel job={job} base={base} busy={busy} call={call} reload={reload} />}
        </div>
      </div>
      )}
    </>
  );
}

type Panel = "staffing" | "sampling" | "pieceBuild" | "pieceScenic" | "finalApproval" | "packaged" | "finished" | "delivery" | "money" | "billing" | "variations" | "drawings" | "design" | "materials" | "parts" | "days" | "collection" | "snags" | "photos" | "certs" | "storage" | "files";
/** Which of the build's panels each stage page shows (more of each stage's own tools come in later steps) */
const STAGE_PANELS: Record<BuildStage, Panel[]> = {
  quote: ["money", "variations", "parts"],
  confirmation: ["design", "collection", "money", "billing"],
  technical_design: ["drawings", "design", "files"],
  staffing: ["staffing", "parts", "days"],
  sampling: ["sampling", "design", "photos"],
  build: ["pieceBuild", "parts", "materials", "drawings", "snags", "photos", "certs"],
  scenic: ["pieceScenic", "parts", "snags", "photos", "certs"],
  final_approval: ["finalApproval", "photos", "variations"],
  packaged: ["packaged", "storage", "photos"],
  finished: ["finished", "collection", "snags"],
  delivery: ["delivery", "collection", "storage", "billing"],
};
