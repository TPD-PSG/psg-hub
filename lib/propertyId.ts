// Which property a Property request is about (18 Dec 2026: Cameo House joins Cockshute, so more than one).
// No id means property 1 (Cockshute), as before; an id that isn't a property gives null.
import { prisma } from "@/lib/prisma";

export const FIRST_PROPERTY_ID = 1;

export async function propertyIdOf(v: unknown): Promise<number | null> {
  const id = v == null || v === "" ? FIRST_PROPERTY_ID : Number(v);
  if (!Number.isInteger(id) || id <= 0) return null;
  if (id === FIRST_PROPERTY_ID) return id; // made on first visit if it isn't there yet
  return (await prisma.property.findUnique({ where: { id }, select: { id: true } }))?.id ?? null;
}
