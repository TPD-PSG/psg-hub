// Which Finance signature an email gets (18 Dec 2026): TWS's for a TWS company (a workshop space, or named The
// Workshop Stoke), with its own registered details from its company record; PSG's for everything else.
import { prisma } from "@/lib/prisma";
import type { SignatureBrand } from "@/lib/invoiceEmail";

export async function signatureFor(entityId: number | null | undefined): Promise<{ brand: SignatureBrand; legal: string | null | undefined }> {
  if (!entityId) return { brand: "psg", legal: undefined };
  const e = await prisma.entity.findUnique({
    where: { id: entityId },
    select: { name: true, hasSpace: true, spaceKind: true, companyProfile: { select: { legalName: true, companyNumber: true, registeredAddress: true } } },
  });
  if (!e || !((e.hasSpace && e.spaceKind === "workshop") || /workshop stoke/i.test(e.name))) return { brand: "psg", legal: undefined };
  const p = e.companyProfile;
  // "The Workshop Stoke Limited. Registered in England and Wales, company no. 123. Registered office: …"
  const legal = p?.companyNumber
    ? `${p.legalName || e.name}. Registered in England and Wales, company no. ${p.companyNumber}.${p.registeredAddress ? ` Registered office: ${p.registeredAddress.replace(/\s*\n\s*/g, ", ")}.` : ""}`
    : null;
  return { brand: "tws", legal };
}
