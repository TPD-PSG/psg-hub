// The kinds of Hub notification that can also go by WhatsApp (1 Dec 2026). An admin ticks which ones
// in Hub Settings → WhatsApp; nothing goes by WhatsApp until they do, and only to people who've
// switched it on with their mobile number on their profile.
export const NOTIFY_KINDS = [
  { key: "build_confirmed", label: "A TWS build is confirmed", area: "TWS builds" },
  { key: "piece_problem", label: "A problem or question raised on a piece", area: "TWS builds" },
  { key: "scenic_check", label: "A piece submitted for scenic checks (to the PM)", area: "TWS builds" },
  { key: "designer_answered", label: "The designer answers a sample or a finished piece", area: "TWS builds" },
  { key: "reschedule_request", label: "Running late, or a reschedule asked (to workshop managers)", area: "TWS builds" },
  { key: "reschedule_decided", label: "A reschedule approved or turned down", area: "TWS builds" },
  { key: "repair_reported", label: "A repair reported", area: "TWS builds" },
  { key: "incident_reported", label: "An accident, incident or near miss reported", area: "Health & safety" },
  { key: "equipment_failed", label: "A machine fails its check (out of use)", area: "Health & safety" },
  { key: "task_assigned", label: "A task assigned to you", area: "Tasks" },
  { key: "signoff_needed", label: "A task needs your sign-off", area: "Tasks" },
  { key: "crew_offer_answered", label: "Crew answer an offer", area: "Rentals & crew" },
  { key: "rental_request", label: "A client asks for a quote or accepts a hire", area: "Rentals & crew" },
  { key: "variation_decided", label: "A client approves or declines a variation", area: "TWS builds" },
] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number]["key"];
export const isNotifyKind = (k: unknown): k is NotifyKind => NOTIFY_KINDS.some(x => x.key === k);
