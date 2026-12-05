// Rental T&Cs pasted into a space (5 Dec 2026), printed on the last page of hire quotes.

/** A heading in pasted terms: a numbered all-capitals line ("1. DEFINITIONS") or a line in capitals. */
export const isTermsHeading = (line: string) => line.length <= 90 && /[A-Z]{3}/.test(line) && line === line.toUpperCase() && !/[a-z]/.test(line);
