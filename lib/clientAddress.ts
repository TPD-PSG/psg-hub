// A client company's billing address for a hire's quote (8 Dec 2026): its billing address (else its
// address), a part to a line, as the Client box on the PDF shows it. Shared by the server and the pages.
export function clientAddressText(c: { billingAddress?: string | null; address?: string | null } | null | undefined): string {
  const raw = (c?.billingAddress?.trim() || c?.address?.trim() || "");
  return raw.split(/[\n,]+/).map(x => x.trim()).filter(Boolean).join("\n");
}
