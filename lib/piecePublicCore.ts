// A scenery label's no-login page: the kinds of file a piece holds and which of them it shows
// (no server imports, so screens can use it too).
export const PIECE_FILE_KINDS = {
  drawing: "Build drawing",
  assembly: "Assembly drawing",
  rigging: "Rigging certificate",
  fire: "Fire safety certificate",
  reference: "Reference (private)",
} as const;
export type PieceFileKind = keyof typeof PIECE_FILE_KINDS;
export const PUBLIC_KINDS: PieceFileKind[] = ["drawing", "assembly", "rigging", "fire"];
export const CERT_KINDS_PIECE: PieceFileKind[] = ["rigging", "fire"];
export const readPieceKind = (v: unknown): PieceFileKind | null => (typeof v === "string" && v in PIECE_FILE_KINDS ? (v as PieceFileKind) : null);
export const validToken = (t: string) => /^[A-Za-z0-9_-]{20,40}$/.test(t);

/** The address a scenery label's QR holds: the piece's no-login page. */
export const piecePublicUrl = (base: string, token: string) => `${base.replace(/\/$/, "")}/piece/${token}`;
