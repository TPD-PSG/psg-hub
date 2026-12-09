// What the Hub's crew app routes send back (app/api/crew-app/me/*).
export type QualState = "none" | "ok" | "soon" | "expired";
export type CrewDetails = { name: string | null; email: string | null; phone: string | null; discipline: string | null; type: string };
export type Bank = { accountName: string; sortCode: string; masked: string; receiverType: "BUSINESS" | "PERSON"; changedAt: string } | null;
export type Insurance = { provider: string | null; policyNo: string | null; coverType: string | null; expiresAt: string | null; state: QualState; hasCopy: boolean } | null;
export type Ticket = { id: number; kind: string; kindLabel: string; title: string; number: string | null; issuedAt: string | null; expiresAt: string | null; state: QualState; hasCopy: boolean; canRemove: boolean };
export type Tickets = { tickets: Ticket[]; kinds: { value: string; label: string }[] };
export type DayOff = { id: number; startDate: string; endDate: string; reason: string | null; canRemove: boolean };
export type DaysOff = { daysOff: DayOff[] };
export type NotifyKind = { key: string; label: string; area: string; locked: boolean; chosen: boolean; hub: boolean; email: boolean; whatsapp: boolean; teams?: boolean };
export type NotifySettings = { kinds: NotifyKind[]; email: boolean; whatsapp: boolean; teams: boolean };
export type Device = { id: number; app: string; name: string | null; platform: string | null; createdAt: string; lastUsedAt: string; push: boolean; thisPhone: boolean };
