// Approvals page rules (11 Dec 2026), with no database, so tests can load them.

/** H&S lines that are sign-offs (not reviews due or actions). */
export const isHsSignOff = (what: string) => /^(Countersign|Read and sign|Sign the toolbox talk)/.test(what);
