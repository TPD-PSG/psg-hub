// Every kind of Hub notification, with the Hub's starting defaults (1 Dec 2026). Each person can
// choose, for each kind, whether it shows in the Hub, comes by email, WhatsApp or Teams (My
// notifications → Settings). Admins can change the defaults and lock a kind on in the Hub (Hub
// Settings → Notifications). The defaults here are what the Hub did before the settings existed:
// everything in the Hub, email only where the Hub already emailed, nothing by WhatsApp.
// audience: "staff" kinds go to PSG people; "client" kinds go to client and designer logins.
// needs: what someone must be able to open to get this kind — a space of that kind (TWS workshop,
// Rentals & crew) or a module. Without it the kind is left off their settings and never sent to them.
// Kinds addressed to you personally (your task, crew work offered to you) and safety ones need nothing.
// ownEmail: the Hub already sends its own fuller email for this kind; the person's email choice
// decides whether they get it, instead of the plain notification email.
export type KindDef = {
  key: string; label: string; area: string; audience: "staff" | "client";
  hub?: boolean; email?: boolean; whatsapp?: boolean; teams?: boolean; locked?: boolean; ownEmail?: boolean;
  needs?: { space?: "workshop" | "rentals"; module?: string };
};

export const NOTIFY_KINDS = [
  { key: "build_confirmed", label: "A TWS build is confirmed (if you're on the build-confirmed list)", area: "TWS builds", audience: "staff", needs: { space: "workshop" }, email: true, ownEmail: true },
  { key: "tws_bill_after", label: "A TWS build billed after is delivered: flag it to invoice (workshop managers)", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "piece_problem", label: "A problem or question raised on a piece", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "piece_answered", label: "Your problem or question on a piece is answered", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "scenic_check", label: "A piece submitted for scenic checks", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "designer_answered", label: "The designer answers a sample or a finished piece", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "drawing_decided", label: "A client approves drawings or asks for changes", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "variation_decided", label: "A client approves or declines a variation", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "reschedule_request", label: "Running late, or a reschedule asked", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "reschedule_decided", label: "Your reschedule is approved or turned down", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "repair_reported", label: "A repair reported", area: "TWS builds", audience: "staff", needs: { space: "workshop" } },
  { key: "incident_reported", label: "An accident, incident or near miss reported (serious ones by email)", area: "Health & safety", audience: "staff", email: true, ownEmail: true, locked: true },
  { key: "incident_action", label: "An incident action given to you, or overdue", area: "Health & safety", audience: "staff" },
  { key: "hs_policy_issued", label: "A new Health and Safety Policy version to read and sign", area: "Health & safety", audience: "staff" },
  { key: "hs_ticket", label: "A ticket is running out (yours, or one you look after as an H&S lead)", area: "Health & safety", audience: "staff" },
  { key: "hs_toolbox", label: "You're asked to sign a toolbox talk you were at", area: "Health & safety", audience: "staff" },
  { key: "hs_check", label: "A check failed and the action is down to you", area: "Health & safety", audience: "staff" },
  { key: "hs_ra", label: "A risk assessment to countersign, or to read and sign", area: "Health & safety", audience: "staff" },
  { key: "rec_approval", label: "Recruitment: a job or offer for you to approve, or your job approved or sent back", area: "Recruitment", audience: "staff", email: true },
  { key: "rec_applicant", label: "Recruitment: a new applicant for a job you're hiring for", area: "Recruitment", audience: "staff" },
  { key: "rec_team", label: "Recruitment: an applicant reached a stage, a scorecard to add, or an interview booked", area: "Recruitment", audience: "staff", email: true },
  { key: "rec_payroll", label: "Recruitment: a new starter's payroll details to add to Sage (Finance)", area: "Recruitment", audience: "staff", email: true },
  { key: "equipment_failed", label: "A machine fails its check (out of use)", area: "Health & safety", audience: "staff", needs: { space: "workshop" }, locked: true },
  { key: "task_assigned", label: "A task assigned to you", area: "Tasks & meetings", audience: "staff" },
  { key: "signoff_needed", label: "A task needs your sign-off", area: "Tasks & meetings", audience: "staff" },
  { key: "task_due", label: "Your task is due today or overdue", area: "Tasks & meetings", audience: "staff" },
  { key: "meeting_actions", label: "Overdue actions from a meeting you ran", area: "Tasks & meetings", audience: "staff" },
  { key: "meeting_poll", label: "You're asked to vote on a meeting time, or a poll you're in picks its time", area: "Tasks & meetings", audience: "staff" },
  { key: "handover", label: "A leaver's work handed to you", area: "Tasks & meetings", audience: "staff" },
  { key: "key_date", label: "A key date coming up on your production", area: "Productions", audience: "staff", needs: { module: "productions" } },
  { key: "budget_alert", label: "A budget nearly spent or over", area: "Productions", audience: "staff", needs: { module: "productions" } },
  { key: "coster_signoff", label: "You're asked to sign off a staffing coster", area: "Productions", audience: "staff" },
  { key: "coster_decided", label: "A staffing coster you sent is signed off, or changes are asked for", area: "Productions", audience: "staff", needs: { module: "productions" } },
  { key: "show_report", label: "A show report comes in, with its summary", area: "Productions", audience: "staff", needs: { module: "productions" }, hub: false },
  { key: "weekly_digest", label: "Monday round-up of your shows' week", area: "Productions", audience: "staff", needs: { module: "productions" } },
  { key: "crew_offer_answered", label: "Crew answer an offer", area: "Rentals & crew", audience: "staff", needs: { space: "rentals" } },
  { key: "crew_expense_sent", label: "Crew send an expense for a job you set up", area: "Rentals & crew", audience: "staff", needs: { space: "rentals" } },
  { key: "crew_job_done", label: "A crew job you set up is done: flag it ready to invoice", area: "Rentals & crew", audience: "staff", needs: { space: "rentals" } },
  { key: "rental_request", label: "A client asks for a quote or accepts a hire", area: "Rentals & crew", audience: "staff", needs: { space: "rentals" } },
  { key: "crew_signup", label: "Someone signs up to join the crew list", area: "Rentals & crew", audience: "staff", needs: { module: "crew" } },
  { key: "crew_insurance", label: "Crew add their own insurance", area: "Rentals & crew", audience: "staff", needs: { module: "crew" } },
  { key: "supplier_insurance", label: "A supplier's insurance is running out or has run out", area: "Hub", audience: "staff", needs: { module: "suppliers" } },
  { key: "crew_expiry", label: "A crew member's ticket, insurance or passport is running out, or an IR35 review is due", area: "Rentals & crew", audience: "staff", needs: { module: "crew" } },
  { key: "crew_offer", label: "You're offered crew work", area: "Rentals & crew", audience: "staff" },
  { key: "crew_booking", label: "You're pencilled, booked or let go on a crew booking", area: "Rentals & crew", audience: "staff" },
  { key: "show_access_ask", label: "A freelancer accepts a place on a show you run: give them the show in the PSG Hub app?", area: "Rentals & crew", audience: "staff", needs: { module: "crew" } },
  { key: "crew_booking_answered", label: "Crew accept or can't do a crew booking you run", area: "Rentals & crew", audience: "staff", needs: { module: "crew" } },
  { key: "marketing_batch", label: "The marketing bot's weekly batch is ready to approve", area: "Business", audience: "staff", needs: { module: "marketing" }, email: true, ownEmail: true },
  { key: "marketing_lead", label: "A new marketing lead comes in for a brand you approve", area: "Business", audience: "staff", needs: { module: "marketing" } },
  { key: "marketing_reviews", label: "A new Google review comes in for a brand you approve", area: "Business", audience: "staff", needs: { module: "marketing" } },
  { key: "marketing_review_request", label: "Review requests are ready to check for a brand you approve (work just finished)", area: "Business", audience: "staff", needs: { module: "marketing" } },
  { key: "marketing_competitors", label: "The weekly competitor watch summary is ready (marketing report recipients)", area: "Business", audience: "staff", needs: { module: "marketing" } },
  { key: "marketing_awards", label: "An award entry's deadline is 14, 7 or 2 days away and it isn't entered yet (the brand's approvers and whoever added it)", area: "Business", audience: "staff", needs: { module: "marketing" } },
  { key: "marketing_switch", label: "Direct posting has had a clean month, so SocialPilot can be cancelled (admins)", area: "Business", audience: "staff", needs: { module: "marketing" } },
  { key: "venue_suggestion", label: "A venue change or new venue suggested from x-over, Night Run or Stagecycle, waiting on Venues › Suggestions (admins)", area: "Productions", audience: "staff", needs: { module: "venues" } },
  { key: "marketing_apps_newsletter", label: "The monthly PSG Apps newsletter draft is ready to check and approve (app brands' approvers)", area: "Business", audience: "staff", needs: { module: "marketing" }, email: true, ownEmail: true },
  { key: "marketing_ads", label: "Google Ads are paused for a brand you approve (cap reached, or cost per click too high)", area: "Business", audience: "staff", needs: { module: "marketing" } },
  { key: "intercompany_comment", label: "A comment on an inter-company month you approve or invoice", area: "Business", audience: "staff" },
  { key: "invoice_due", label: "An invoice is due", area: "Business", audience: "staff", needs: { module: "finance" } },
  { key: "recurring_invoice", label: "A repeating invoice's draft is ready to check and send", area: "Business", audience: "staff", needs: { module: "finance" } },
  { key: "projections_alert", label: "Projections: Monday warning when the cash goes below a version's warning level, or the real money drifts from the projection", area: "Business", audience: "staff", needs: { module: "finance" }, email: true },
  { key: "projections_review", label: "Projections: a quarterly review is ready to prepare (when a quarter ends)", area: "Business", audience: "staff", needs: { module: "finance" }, email: true },
  { key: "invoice_bounced", label: "An invoice email the Hub sent bounced back (didn't arrive)", area: "Business", audience: "staff", needs: { module: "finance" } },
  { key: "finance_flag", label: "Rentals & Crew or TWS flag something to invoice or pay", area: "Business", audience: "staff", needs: { module: "finance" } },
  { key: "invoice_approval", label: "A supplier invoice for you to approve (your PO, job or show)", area: "Business", audience: "staff", email: true }, // addressed to the budget owner, whatever their modules
  { key: "po_approval", label: "A purchase order waits for Finance to approve", area: "Business", audience: "staff", needs: { module: "finance" } },
  { key: "tws_materials_check", label: "A TWS materials PO or stock take waits for you (as a named materials approver)", area: "Business", audience: "staff" },
  { key: "po_decided", label: "A purchase order you raised (or for your crew booking) is approved or sent back", area: "Business", audience: "staff" },
  { key: "invoice_queried", label: "A budget owner queries a supplier invoice", area: "Business", audience: "staff", needs: { module: "finance" } },
  { key: "supplier_bank_changed", label: "Someone adds or changes a supplier's bank details", area: "Business", audience: "staff", email: true, needs: { module: "finance" } },
  { key: "bid_review", label: "A bid answer sent to you for review, or your answer approved or commented on", area: "Business", audience: "staff" },
  { key: "show_closed", label: "A show closed: time to follow up with the client", area: "Business", audience: "staff" }, // goes to the deal's owner, so it's theirs whatever their modules
  { key: "leave_request", label: "Someone asks for a holiday or leave you approve (or cancels one)", area: "Holidays", audience: "staff", email: true },
  { key: "leave_decided", label: "Your holiday or leave is approved or declined", area: "Holidays", audience: "staff", email: true },
  { key: "ticket_new", label: "Someone raises a help desk ticket (admins)", area: "Hub", audience: "staff", teams: true },
  { key: "idea_new", label: "Someone adds an idea to the roadmap (admins)", area: "Hub", audience: "staff", teams: true },
  { key: "ticket_resolved", label: "A help desk ticket you raised is resolved or needs more from you", area: "Hub", audience: "staff" },
  { key: "idea_done", label: "A roadmap idea you raised is done", area: "Hub", audience: "staff" },
  { key: "whats_new", label: "What's new in the Hub: Monday email of last week's additions", area: "Hub", audience: "staff", hub: false, email: true, ownEmail: true },
  { key: "fun_roundup", label: "The Fun Corner round-up", area: "Hub", audience: "staff", needs: { module: "fun" } },
  { key: "drawing_to_sign", label: "Drawings to sign off", area: "Your builds", audience: "client" },
  { key: "variation_for_client", label: "A variation to approve, or recorded", area: "Your builds", audience: "client" },
  { key: "repair_update", label: "A repair booked in or done", area: "Your builds", audience: "client" },
  { key: "designer_samples", label: "Samples or pieces to look at", area: "Your builds", audience: "client" },
  { key: "ticket_resolved_client", label: "A help desk ticket you raised is resolved or needs more from you", area: "Help desk", audience: "client" },
  { key: "app_failed_payment", label: "A customer's payment failed in one of PSG's apps (x-over, Stage Door, Stagecycle, Nightrun)", area: "PSG Apps", audience: "staff", needs: { module: "apps" }, email: true },
  { key: "app_report", label: "A bug, idea or support email comes in for a PSG app (if you can act in the apps)", area: "PSG Apps", audience: "staff", needs: { module: "apps" } },
  { key: "app_claude_spend", label: "Ask Claude passes 80% of its monthly limit (if you can act in the apps)", area: "PSG Apps", audience: "staff", needs: { module: "apps" } },
  { key: "app_idea", label: "Someone sends in an idea for a PSG app (if you can act in the apps)", area: "PSG Apps", audience: "staff", needs: { module: "apps" } },
  { key: "app_down", label: "A PSG app stops answering, or is back up (if you can act in the apps)", area: "PSG Apps", audience: "staff", needs: { module: "apps" }, email: true, teams: true },
  { key: "hub_notice", label: "A PSG Hub notice starts, e.g. emergency fixes only (also shown as a band on Hub Home)", area: "PSG Apps", audience: "staff", hub: false },
  { key: "designer_added", label: "You're added as the designer on a build", area: "Your builds", audience: "client" },
  // Events stage 2.8 (19 Dec 2026): proposals sent to clients
  { key: "event_proposal_opened", label: "A client opens an events proposal you sent", area: "Events", audience: "staff", needs: { module: "events" }, teams: true },
  { key: "event_proposal_accepted", label: "A client accepts and signs an events proposal you sent", area: "Events", audience: "staff", needs: { module: "events" }, email: true, teams: true },
  { key: "event_fee_to_invoice", label: "An events proposal is accepted: raise the first fee invoice (Finance)", area: "Events", audience: "staff", needs: { module: "events" }, email: true },
  // Events stage 3.2 (19 Dec 2026): to crew booked on an event
  { key: "event_run_sheet_sent", label: "An event's run sheet is sent to your phone", area: "Events", audience: "staff" },
  { key: "event_issue_reported", label: "Crew report a live issue from their phone at an event you're on", area: "Events", audience: "staff", needs: { module: "events" } },
  { key: "event_hours_over", label: "Crew at an event you're on pass 12 h (or the 14 h maximum) in a day", area: "Events", audience: "staff", needs: { module: "events" }, teams: true },
  { key: "event_weather_over", label: "The forecast for an event you're on goes over a supplier's wind limit", area: "Events", audience: "staff", needs: { module: "events" } },
  { key: "event_fee_due_build", label: "An event management fee payment is still unpaid a week before the build, or at it (events lead and Finance)", area: "Events", audience: "staff", needs: { module: "events" }, email: true, teams: true },
  { key: "event_wrap_finance", label: "An event's agreed extras are sent to invoice, or an event closes with its margin (Finance)", area: "Events", audience: "staff", needs: { module: "events" }, email: true, teams: true },
  { key: "event_funds_received", label: "Client funds come in for an event you're on (events lead and Finance)", area: "Events", audience: "staff", needs: { module: "events" }, teams: true },
  { key: "event_funds_waiting", label: "A supplier invoice goes to the client to approve, or still waits after two days", area: "Events", audience: "staff", needs: { module: "events" }, teams: true },
  { key: "event_hold_expiring", label: "A venue hold you made, or any as an events lead, ends within a few days", area: "Events", audience: "staff", needs: { module: "events" }, teams: true },
  { key: "event_certs_missing", label: "A booked supplier's certificate is missing or out of date, three weeks before an event you're on", area: "Events", audience: "staff", needs: { module: "events" }, teams: true },
  { key: "event_checklist_overdue", label: "A checklist item on an event you're on goes past its date", area: "Events", audience: "staff", needs: { module: "events" }, teams: true },
  { key: "event_over_budget", label: "An event's budget is nearly spent, or a line goes over", area: "Events", audience: "staff", needs: { module: "events" }, teams: true },
  { key: "event_client_update", label: "A client signs off, comments, approves an invoice or messages on an event you're on", area: "Events", audience: "staff", needs: { module: "events" }, teams: true },
  { key: "event_for_client", label: "Something from your events team: to sign off, a message, an invoice to approve", area: "Your events", audience: "client", email: true },
  { key: "event_break_due", label: "Your tea or meal break is due at an event (crew)", area: "Events", audience: "staff" },
] as const satisfies readonly KindDef[];

export type NotifyKind = (typeof NOTIFY_KINDS)[number]["key"];
export const isNotifyKind = (k: unknown): k is NotifyKind => NOTIFY_KINDS.some(x => x.key === k);
export const kindDef = (k: string): KindDef | undefined => (NOTIFY_KINDS as readonly KindDef[]).find(x => x.key === k);
export const KIND_AREAS = [...new Set(NOTIFY_KINDS.map(k => k.area))];

export type Channels = { hub: boolean; email: boolean; whatsapp: boolean; teams: boolean };
export const CHANNELS = ["hub", "email", "whatsapp", "teams"] as const;
export type KindDefault = Channels & { locked: boolean };

/** The Hub's built-in default for a kind. */
export const builtInDefault = (k: KindDef): KindDefault => ({ hub: k.hub ?? true, email: k.email ?? false, whatsapp: k.whatsapp ?? false, teams: k.teams ?? false, locked: k.locked ?? false });

/** A person's choice, with a lock applied: a locked kind always shows in the Hub. */
export const applyLock = (c: Channels, d: KindDefault): Channels => (d.locked ? { ...c, hub: true } : c);
