// TV pairing codes (18 Dec 2026): short, easy to read across a room and type on a phone. No Hub imports, so tests load it.
export const PAIR_ALPHABET = "ACDEFHJKMNPRTUVWXY34679"; // no 0/O, 1/I/L, 2/Z, 5/S, 8/B, G/6 look-alikes
export const PAIR_MINUTES = 15;
/** A code from random bytes (6 characters, shown as ABC 123). */
export const codeFrom = (bytes: Uint8Array) => Array.from(bytes.slice(0, 6), b => PAIR_ALPHABET[b % PAIR_ALPHABET.length]).join("");
/** What someone typed, tidied: capitals, spaces and dashes dropped, O read as 0 is not allowed so left as typed. */
export const tidyCode = (v: unknown) => (typeof v === "string" ? v.toUpperCase().replace(/[\s-]/g, "") : "");
export const validCode = (v: string) => v.length === 6 && [...v].every(c => PAIR_ALPHABET.includes(c));
export const showCode = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;
