// Marketing stage 2e (6 Dec 2026): leads in the database. New leads tell the brand's approvers;
// "Add to BD" makes a BD deal at Lead stage carrying the lead's source; the enquiries inbox
// (MARKETING_ENQUIRIES_MAILBOX in Railway) is read every 15 minutes beside the invoice mailboxes.
import { prisma } from "@/lib/prisma";
import { graphAppToken } from "@/lib/mail";
import { deliver } from "@/lib/notifyPrefs";
import { dealFrom, leadFromEmail, leadSourceLine, sourceLabel, type LeadInput, type LeadSource } from "@/lib/marketingLeadCore";

export const LEAD_SELECT = {
  id: true, brandId: true, source: true, channel: true, campaignId: true, page: true, name: true, organisation: true,
  email: true, phone: true, message: true, status: true, opportunityId: true, createdAt: true, decidedAt: true,
  brand: { select: { id: true, name: true, color: true } }, campaign: { select: { id: true, name: true } },
} as const;

/** The people told about a brand's new leads: its named approvers, else the admins. */
async function approversOf(brandId: number | null): Promise<number[]> {
  if (brandId) {
    const named = await prisma.marketingBrandApprover.findMany({ where: { brandId }, select: { userId: true } });
    if (named.length) return named.map(a => a.userId);
  }
  return (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id);
}

/** Save a lead and tell the approvers. A campaign that doesn't exist is dropped, not refused. */
export async function createLead(l: LeadInput, o: { source: LeadSource; brandId: number | null; createdById?: number | null; emailMessageId?: string | null }) {
  const campaignId = l.campaignId && (await prisma.marketingCampaign.findUnique({ where: { id: l.campaignId }, select: { id: true } })) ? l.campaignId : null;
  const lead = await prisma.marketingLead.create({
    data: { ...l, campaignId, source: o.source, brandId: o.brandId, createdById: o.createdById ?? null, emailMessageId: o.emailMessageId ?? null },
    select: LEAD_SELECT,
  });
  if (o.source !== "manual") {
    const who = lead.organisation ? `${lead.name} (${lead.organisation})` : lead.name;
    const users = await approversOf(lead.brandId);
    await deliver(users.map(userId => ({
      userId, kind: "marketing_lead" as const, link: "/marketing?tab=campaigns",
      title: `New lead${lead.brand ? ` for ${lead.brand.name}` : ""}: ${who}`.slice(0, 160),
      body: `${sourceLabel(lead.source)}${lead.message ? ` · ${lead.message.slice(0, 120)}` : ""}`,
    }))).catch(e => console.error("[marketing lead alert]", e instanceof Error ? e.message : e));
  }
  return lead;
}

/** "Add to BD": a deal at Lead stage, owned by whoever pressed it, with the lead's source. Once only. */
export async function addLeadToBd(leadId: number, userId: number) {
  const lead = await prisma.marketingLead.findUnique({ where: { id: leadId }, select: { ...LEAD_SELECT, brand: { select: { id: true, name: true, color: true, entityId: true } } } });
  if (!lead) return { error: "That lead has gone", status: 404 } as const;
  if (lead.status === "added" && lead.opportunityId) return { error: "It's already in BD", status: 409 } as const;
  const deal = dealFrom(lead);
  return prisma.$transaction(async tx => {
    const opp = await tx.opportunity.create({
      data: {
        title: deal.title, description: deal.description, type: "other", stage: "lead",
        entityId: lead.brand?.entityId ?? null, ownerUserId: userId, leadSource: leadSourceLine(lead),
        activities: { create: { kind: "stage", text: "Deal added from a marketing lead", userId } },
      },
      select: { id: true },
    });
    await tx.marketingLead.update({ where: { id: lead.id }, data: { status: "added", opportunityId: opp.id, decidedById: userId, decidedAt: new Date() } });
    return { opportunityId: opp.id };
  });
}

// ── The enquiries inbox ──────────────────────────────────────────────────────────────────────────
const G = "https://graph.microsoft.com/v1.0";
type Msg = { id: string; subject?: string; from?: { emailAddress?: { address?: string; name?: string } }; bodyPreview?: string };

/** Read the enquiries inbox: each unread email becomes a lead (once), then is marked read. Off
 *  until MARKETING_ENQUIRIES_MAILBOX is set. MARKETING_ENQUIRIES_BRAND (a brand id) says whose
 *  leads they are; else the first active brand. Never run locally or in tests. */
export async function readEnquiriesInbox(): Promise<{ off: true } | { read: number; added: number; error?: string }> {
  const box = (process.env.MARKETING_ENQUIRIES_MAILBOX ?? "").trim();
  if (!box) return { off: true };
  const out = { read: 0, added: 0 } as { read: number; added: number; error?: string };
  try {
    const token = await graphAppToken();
    const u = encodeURIComponent(box);
    const head = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const res = await fetch(`${G}/users/${u}/mailFolders/inbox/messages?$filter=isRead eq false&$top=25&$select=id,subject,from,bodyPreview`, { headers: head });
    if (!res.ok) throw new Error(`Graph ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const list = ((await res.json()) as { value?: Msg[] }).value ?? [];
    const brandEnv = Number(process.env.MARKETING_ENQUIRIES_BRAND);
    const brand = Number.isInteger(brandEnv) && brandEnv > 0
      ? await prisma.marketingBrand.findUnique({ where: { id: brandEnv }, select: { id: true } })
      : await prisma.marketingBrand.findFirst({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true } });
    for (const m of list) {
      out.read++;
      if (!(await prisma.marketingLead.findUnique({ where: { emailMessageId: m.id }, select: { id: true } }))) {
        const own = (m.from?.emailAddress?.address ?? "").toLowerCase() === box.toLowerCase();
        const parsed = own ? null : leadFromEmail(m);
        if (parsed && "lead" in parsed) {
          await createLead(parsed.lead, { source: "email", brandId: brand?.id ?? null, emailMessageId: m.id });
          out.added++;
        }
      }
      await fetch(`${G}/users/${u}/messages/${m.id}`, { method: "PATCH", headers: head, body: JSON.stringify({ isRead: true }) });
    }
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e);
  }
  return out;
}
