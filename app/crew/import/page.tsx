// Replacing TeamTrack, stage 6 (7 Dec 2026): import people from TeamTrack. PSG staff only (the Crew area).
import TeamtrackImport from "./TeamtrackImport";

export const metadata = { title: "Import from TeamTrack · PSG Hub" };

export default function CrewImportPage() {
  return <TeamtrackImport />;
}
