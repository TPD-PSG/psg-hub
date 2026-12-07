// A TWS build's project logo (8 Dec 2026, Toby): uploaded at the top of the build page (stored as the
// build's "artwork" file, which the scenery labels have always used), else its production's logo.
// It goes on the build's client paperwork (quotes, variations, collection pack) and all its labels,
// never on purchase orders. Safe to use in the browser: no database here.

export const artworkUrl = (jobId: number, fileId: number) => `/api/build-packages/${jobId}/artwork?v=${fileId}`;

/** Select this on a job to work out its project logo. */
export const PROJECT_LOGO_SELECT = {
  id: true,
  files: { where: { kind: "artwork" }, orderBy: { createdAt: "desc" as const }, take: 1, select: { id: true } },
  forProduction: { select: { logoUrl: true } },
};

export type ProjectLogoSource = { id: number; files?: { id: number }[] | null; forProduction?: { logoUrl?: string | null } | null };

/** The build's own logo, else its production's, else none. */
export function projectLogoUrl(job: ProjectLogoSource | null | undefined): string | null {
  if (!job) return null;
  const f = job.files?.[0];
  return f ? artworkUrl(job.id, f.id) : job.forProduction?.logoUrl ?? null;
}
