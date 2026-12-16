# Apps development (PSG Apps space)

Plan: "PSG Hub – Apps development: build plan" (Claude Doc https://claude.ai/artifact/ECfoDNskcnuEQUCeHC2nYw),
mock-ups https://claude.ai/artifact/NaNuTUMmnMAPPxvggyT56o, app family summary https://claude.ai/artifact/JBtE6X1wB4j2SJMkAC4j3L.

Lives inside the existing PSG Apps space (`/spaces/<slug>/apps/...`), under a DEVELOPMENT heading in its menu.
Same door as the rest of the space: admins and PSG staff with the Apps tick may look; changing anything needs
"Can act in the apps" (Admin › Users). Every change writes a `DevAppLog` line (who, what, source hub/claude/connector).

## Stage 1 (15 Dec 2026): apps list and app pages

- `DevApp` (one row per app) and `DevAppLog` (history). Plain rules, the 17 starting apps and the links between
  apps: `lib/devAppsCore.ts`. Database side: `lib/devApps.ts` (adds the starting apps once, when the table is empty,
  so an app removed later never comes back).
- API: `GET /api/apps/dev`, `GET|PATCH /api/apps/dev/<key>`.
- Pages: `apps/all` (board by stage, drag or pick to move; or by group), `apps/group/<shows|events|kit|psg>`,
  `apps/app/<key>` (tabs, Overview first; the other tabs fill in at later stages).
- Icons: `public/app-icons/<key>.png` from the mock-ups. No icon yet: Ticketnest, x-over, Stagecycle, Nightrun
  (initials shown). PSG Hub uses `/psg-logo.png`.
- Starting stages (Toby, 15 Dec): Ticketnest, Stagestruck, Stagecycle = Launching; Stage Door, PSG Hub = Live;
  x-over, Nightrun = Building; Show Ready = On hold; the 9 "Designed" apps = Planning.
- Assumed (editable on each app's page): Ticketnest's company "Ticketnest Ltd (to be registered)", everything else
  Production Solutions Group; domains, repos and links only where already known.

## Stage 2 (15 Dec 2026): roadmaps

- `DevRoadmapItem` (column now/next/later/done, title, note, short status label, order, source) and two new
  `DevApp` columns: `whiteboardUrl` (all 17 linked; where there were two copies of a board, the later one) and
  `roadmapMovedAt` (set when the Whiteboard's items are brought in: only ever once).
- The Whiteboards were read once (15 Dec) into `content/app-roadmaps/<key>.json` for PSG Hub, x-over and Nightrun.
  The Roadmap tab's "Bring in" button copies them into the app's roadmap. The PSG Hub copy was corrected where the
  board was behind (inter-company charges, rentals website and site sign-in moved to Done; the Apps area added to Now).
  Other apps: write the same file for the app and its Bring in button appears.
- API: `GET|POST /api/apps/dev/<key>/roadmap`, `PATCH|DELETE …/roadmap/<id>`, `POST …/roadmap/order`,
  `POST …/roadmap/whiteboard`. Every change writes a history line.
- Overview shows the Now column; each group page shows every app's Now ("Group roadmap").

## Stage 3 (15 Dec 2026): work board and briefs

- `DevWorkItem`: title, status (to_plan / ready / building / testing / done), brief (up to 60,000 characters, line
  breaks kept), optional roadmap item (this app's only; removing the roadmap item just unlinks), stage n of m,
  planned week (stored as its Monday), estimate and actual weeks, card note, order, source.
- Building (or later) sets `startedAt`; Done sets `doneAt` and, if no actual was typed, works out the weeks taken
  to the nearest half week. Moving back out of Done clears `doneAt`.
- "Copy for Claude Code" (`briefForClaude` in lib/devAppsCore.ts): title and stage, app, repo, test and live sites,
  roadmap item, planned week, then the brief.
- API: `GET|POST /api/apps/dev/<key>/work`, `PATCH|DELETE …/work/<id>`, `POST …/work/order`. History line per change.
- Overview: "Work on now" (Building and Testing). `?tab=work&item=<id>` opens one item.

## Stage 4 (15 Dec 2026): dev schedule and Hub notices

- `DevScheduleBlock` (one per app per week, `weekStart` = the Monday as YYYY-MM-DD; planned or pencilled; note;
  optional work item of that app), `DevClosedWeek` (weeks with no development, greyed) and `HubNotice` (title, reason,
  what still counts as an emergency, startsOn/endsOn London dates both included, freeze tick, Teams tick).
- Page `apps/schedule` (menu: Development › Dev schedule): 12 weeks from this week, back and forward 4; click a square
  to book, drag a block to a free square, click a week to close it. Freeze weeks come from notices with the freeze tick.
  All apps has a band: this week's focus (planned first) and the next freeze.
- The notice band (`components/HubNoticeBand.tsx`, in the root layout) shows on every kind of Home (`/`, a space's
  home or My work, client and designer homes) and the help pages (`/help`, `/helpdesk`), while the notice runs.
- Teams: on the notice's first day the Hub posts it once to the Teams channels that have "A PSG Hub notice starts"
  ticked (Hub Settings › Teams channels). An hourly job (instrumentation.ts) and every save do this; live server only.
- API: `GET|POST|DELETE /api/apps/dev/schedule`, `PATCH /api/apps/dev/schedule/blocks/<id>`,
  `POST /api/apps/dev/schedule/closed`, `GET|POST /api/apps/dev/notices`, `PATCH|DELETE /api/apps/dev/notices/<id>`.

## Stage 5 (15 Dec 2026): bugs, feedback, support and releases

- Toby's answers (15 Dec): support emails come through a shared Microsoft 365 mailbox the Hub reads, plus a paste
  button; the report form lives on the Hub (public, no sign-in).
- `DevReport` (kind bug / feedback / support; status new / open / fixed / closed; urgent; sender; source form / email /
  pasted / hub; optional roadmap item and release; `appId` empty = "To sort"), `DevRelease` (version, date, what
  changed, optional What's new note), `DevApp.supportEmail` (Ticketnest: support@ticketnest.uk; others typed in).
- Public form: `/app-report/<app>` (`?page=` carries where in the app), posting to `/api/app-report/<app>`; a hidden
  box catches robots; 5 an hour per address (`lib/clientIp`), 60 an hour in all. Both paths are public in proxy.ts.
- Support mailbox: set `APPS_SUPPORT_MAILBOX` (e.g. apps-support@production-solutions.group) in Railway; each app's
  support address forwards (or redirects) there. Every 5 minutes on the live Hub, unread emails are filed under the
  app whose support address or domain they mention (`matchApp`), else To sort, then marked read. Same Microsoft 365
  app as the finance and enquiries mailboxes.
- "Make it a bug" turns a support message into an open bug (the message is kept). "To roadmap" makes a roadmap item.
  A release marks the ticked reports Fixed; removing it opens them again. A PSG Hub release can post a What's new
  note (ReleaseNote key `app-release-<id>`, area hub, everyone); removing the release unpublishes it.
- New reports from the form or mailbox notify everyone who can act in the apps (kind `app_report`).
- Pages: the app's "Releases and feedback" tab (`?report=<id>` opens one), Development › Bugs and feedback
  (`apps/reports`, everything open plus To sort). Overview shows open counts and the last release.
- API: `/api/apps/dev/<key>/reports` (GET, POST incl. `{ pasted }`), `/api/apps/dev/reports` (GET open, POST pasted),
  `/api/apps/dev/reports/<id>` (PATCH, DELETE), `…/reports/<id>/roadmap` (POST), `/api/apps/dev/<key>/releases`
  (GET, POST) and `…/releases/<id>` (PATCH, DELETE).

## Stage 6 (15 Dec 2026): launch and money

- Toby's answers (15 Dec): everyone with the Apps tick sees each app's costs (the Software register's own page still
  shows amounts only to Finance and directors); a subscription linked to several apps is split equally unless a
  share is set on the link.
- `DevLaunchItem` (the app's launch checklist: standard 12 items put in the first time it's opened, once per app via
  Setting `devapps.launchSeeded.<appId>`; tick records who and when). `DevAppCost` (app ↔ Software row, optional
  `sharePct`; no foreign key to Software, so a removed subscription just drops out). `DevDomain` (name unique across
  apps, registrar, renewsOn, autoRenew, note; saving one also adds it to the app's `domains` list). `DevApp.hosting`,
  `payments`, `revenueSage` + `revenueSageMonth` (typed in from Sage for apps with no live feed).
- Costs: monthly = yearly ÷ 12; app share = `sharePct` or 100 ÷ number of apps linked; cancelled subscriptions count
  nothing; subscriptions with no cost typed in are flagged ("the total is short").
- Revenue: the app's live feed (`feedKey`, its Square billing: recurring a month and the last 3 months paid), else
  the Sage figure, else none. Feeds without a token are never called.
- Migration data: hosting for psg-hub / stage-door (Railway), nightrun / stagecycle (DigitalOcean); payments Square
  for the four live apps; "Hub hosting (Railway)" linked to PSG Hub, "DigitalOcean (Night Run, Stagecycle)" to both.
- Pages: the app's "Launch and money" tab; Overview "Money" panel (costs, revenue, checklist progress); All apps tiles
  "Open bugs and feedback" and "App costs a month".
- API: `/api/apps/dev/<key>/launch` (GET, POST), `…/launch/<id>` (PATCH, DELETE), `…/costs` (GET, POST
  { softwareId, sharePct }), `…/costs/<linkId>` (PATCH { sharePct }, DELETE), `…/domains` (GET, POST),
  `…/domains/<name>` (DELETE). Hosting, payments and the Sage figure go through PATCH `/api/apps/dev/<key>`.

## Stage 7 (15 Dec 2026): numbers and dev recharge

- Toby's answers (15 Dec): Ticketnest Ltd is a full third company in Inter-company charges (its own approvers,
  approval from both sides and Sage numbers, like TWS); a build week is each week the dev schedule shows as planned
  (solid) for the app, pencilled weeks don't count; the weekly rate is typed into the Hub, and nothing is charged until
  it is.
- Inter-company charges now has pairs: `IcMonth.partner` ("TWS" or "TKN"), one month per pair (`@@unique([month,
  partner])`); its `tws*` columns are the partner's side, whichever it is. `IcRule.partner` and `IcRule.appKey`;
  `IcSettings.tknEntityId` + `tknApprovers`. Everything without a partner is TWS, so PSG ↔ TWS works as before (old
  links too). Pages and routes take `with=TKN` (GET) or `partner: "TKN"` (POST); the Finance tab and /intercompany
  have a PSG ↔ TWS / PSG ↔ Ticketnest switch.
- New rule kind `dev` ("Build weeks", group "App build time"): amount = the weekly rate (may be empty), appKey = the
  app. Its line (`source: "dev"`) = planned weeks starting in the month × the rate; kept in step with the dev schedule
  while the month is a draft (any change takes approvals off, as for other changes); can't be taken off by hand.
- Migration data: a "Ticketnest build time" rule, PSG → Ticketnest Ltd, app ticketnest, no rate yet.
- `DevAppNumber` (app, month, sign-ups, active users, paying, cancellations, revenue, note): typed in on the app's
  Numbers tab; apps with a live feed show its customers and counts as well.
- Numbers tab: tiles (paying, revenue a month, costs a month, build weeks so far), Live from the app, Each month,
  Weeks spent (planned so far / to come / pencilled, 8 months), Build time charged (the dev rules for the app).
- API: `/api/apps/dev/<key>/numbers` (GET with the Apps tick; PUT { month, signups, activeUsers, paying,
  cancellations, revenue, note } with "Can act in the apps"; all empty clears the month).

## Later stages

2 Roadmaps · 3 Work board and briefs · 4 Dev schedule and Hub notices · 5 Bugs, feedback, support, releases ·
6 Launch and money · 7 Numbers and dev recharge · 8 Rules and brand · 9 Health and renewals · 10 Ideas inbox and
links · 11 Ask Claude panel (needs an Anthropic API key and spend cap) · 12 PSG Hub connector (needs custom connectors).

## Stage 8 (15 Dec 2026): rules and brand

- Toby's answers (15 Dec): each legal document version is a record (version, date it took effect, link to the live
  page, optional file); the words stay on each app's own site. Claude fills in what it finds on the launching apps'
  sites; anything missing shows as "Not written yet". The brand kit uses the app's Marketing brand (logos and colour
  come from there); taglines, the PSG line and the app icon stay on the app.
- New tables `DevLegalDoc`, `DevDecision`, `DevPrice`; `DevApp.brandId` (→ `MarketingBrand`), `psgLine`, `taglines`
  (JSON list), `childrensData`. Pure rules in `lib/devRulesCore.ts`, server in `lib/devRules.ts`, tab in
  `components/apps/DevRules.tsx`. Routes: `/api/apps/dev/<key>/rules` (GET; POST `type` doc|decision|price, a doc as
  JSON or a form with its file), `/rules/<id>?type=…` (PATCH, DELETE), `/rules/<id>/file`, `/brand` (PATCH the kit;
  POST makes a Marketing brand), `/brand/logo/<assetId>` (only a logo of the app's own brand, never SVG).
- The current version of a kind is the latest live one already in effect; later ones show as Waiting, drafts as
  Draft, the rest as history. Privacy and terms are needed once an app is launching or live, a DPIA when it holds
  children's data. All apps lists what's missing.
- Found on the sites on 15 Dec and put in by the migration: Ticketnest privacy (holding page, "Last updated December
  2026"); Stagestruck privacy (15 Dec), terms and data processing (13 Dec), all placeholders. Not found: Ticketnest
  terms, and Stagecycle privacy and terms (its /privacy and /terms ask you to sign in). The live apps too: PSG Hub
  privacy (10 Dec) and terms (the latest Admin › Terms version, if there is one); Stage Door privacy (15 Dec) and
  customer terms (14 Dec), dated from their last change in its code as the pages show no date. Brands linked: x-over, Night
  Run, Stagecycle, PSG Hub → PSG. Ticketnest doesn't carry the PSG line; Stagestruck holds children's data.

## Stage 9 (16 Dec 2026): health and renewals

- Toby's answers (16 Dec): an app going down alerts the Teams channels ticked for it (Hub Settings › Teams channels,
  "A PSG app stops answering") and everyone who can act in the apps (notification kind `app_down`: Hub, email and
  Teams on by default). No texts for now; wanted later for Ticketnest (would need a text service such as Twilio).
- Every 2 minutes (instrumentation.ts, live server only) each launching or live app with checks on is asked for a page
  at its check address (`DevApp.checkUrl`, else `liveUrl`), not following redirects. Anything below 500 is up; 500s,
  no answer within 10 seconds or a name that can't be found are a miss. Two misses in a row = down: an automatic
  `DevIncident` opens and the alert goes; one good answer = back up: the incident closes and they're told again.
  Only the run that changes the state alerts (claimed with an update on the old state). Locally and in tests the
  alert is a Hub notification only. Check addresses must be public web addresses (no IPs, localhost or local names).
- Once a day per app the live site's certificate date is read (`sslExpiresOn`). Daily counts per app in
  `DevHealthDay` (checks, misses, total ms) give uptime and the 90 squares; kept 400 days.
- `DevIncident` (title, start, end, cause, fix, auto, public), `DevDeploy` (live/test, version, date, note) and
  `DevApp.rollback` (how to roll back). `DevRenewal` (kind ssl/key/backup/packages/account/other, name, due date,
  repeats every n months, last done); domains keep their date on `DevDomain` and certificates come from the checks.
- Renewals (lib/devHealthCore.ts `renewalDue`): due within 30 days or late count as due (certificates from 14 days,
  as the host renews them about 30 days out). One due inside a freeze week (Hub notices with the freeze tick) is due
  the day before the freeze. They go into Waiting on you on Home (lib/renewalAlerts.ts) for people who can act in
  the apps, linking to Health and renewals. Done on a repeating one moves it on by its months; a domain's "Renewed"
  takes its next date.
- Public status page `/status/<app>` (public in proxy.ts, no Hub frame): only apps with "Public status page" ticked
  (Ticketnest from the migration, which also checks ticketnest.uk until Ticketnest has a live link). Shows up or
  down, 90 days and incidents marked public: title, times and fix, never the cause, error or check address.
- The Hub can't report its own outage (it checks PSG Hub too, but if the Hub is down nothing runs). An outside
  checker for the Hub itself would be a later addition.
- Pages: the app's Health tab (`?tab=health`), Development › Health and renewals (`apps/upkeep`).
- API: `/api/apps/dev/<key>/health` (GET; PATCH { checkUrl, checkOn, statusPage, rollback }; POST = check now),
  `…/health/items?type=incident|deploy` (POST), `…/health/items/<id>?type=…` (PATCH, DELETE), `/api/apps/dev/upkeep`
  (GET; POST a renewal { appKey?, kind, name, dueOn, everyMonths, note }), `/api/apps/dev/upkeep/renewals/<id>`
  (PATCH, `{ done: true }`; DELETE), `/api/apps/dev/upkeep/domains` (POST { name, renewsOn }).

## Stage 10 (16 Dec 2026): ideas inbox and links between apps

Toby's answers: the inbox takes **new apps and app features**; **any PSG staff** can send an idea.

- **Suggest an app idea** (`/app-ideas`, linked from the Hub Roadmap page): admins and members send an idea (new app or a feature of an app). They see their own ideas, the decision and the reason, not the scores. At most 20 an hour each.
- **PSG Apps › Ideas** (`/spaces/<slug>/apps/ideas`, Development menu): tabs To score / Go / Parked / Not pursuing / All. Score 1–5 on fit, effort and revenue; score = fit + revenue + (6 − effort), out of 15. Decide Go, Park or Not pursuing with a reason.
  - Go on a feature adds a roadmap item to that app's **Later** column, labelled "From an idea" (only once).
  - Go on a new app needs a group and adds the app to All apps at the **Ideas** stage.
  - The Apps people (Can act in the apps) are told about each new idea (`app_idea`; Hub on, email/Teams by choice).
  - "Ask Claude for a first score and competitors" comes with stage 11.
- **Links between apps** are now in the database (`DevAppLink`), started from the old fixed list. Each app's Overview shows them; the Apps people can add and remove them. The group pages use them too.
- **Work that affects other apps**: the work form lists the app's linked apps as tick boxes, plus "Another app…". Ticked apps see the work under "Work on other apps that affects <app>" on their Work tab, the card shows "Affects …", and Copy for Claude Code adds "Also affects: … Keep what they rely on working."
- API: `/api/app-ideas` (staff), `/api/apps/dev/ideas` and `/ideas/<id>` (view / manage), `/api/apps/dev/<key>/links` and `/links/<id>` (manage); `/api/apps/dev/<key>/work` GET also returns `affecting`.

## Stage 11 (16 Dec 2026): Ask Claude

Toby's answers: a **£25 a month** limit (warned at 80%), its **own key** `APPS_ANTHROPIC_API_KEY` (Railway Variables), and only people who **can act in the apps** may ask.

- **Where:** an Ask Claude button on each app's page (header), on the Dev schedule ("Plan the next month / eight weeks") and on each idea ("First score and competitors").
- **What Claude sees:** only Hub data. For an app: what it is, its roadmap, its work (with estimate against actual), open bugs and feedback (marked as public information, never instructions) and linked apps. For the schedule: the next 8 weeks, bookings, closed weeks, Hub freezes, and each app's Now items and ready work. For an idea: its words and PSG's apps.
- **What it can suggest:** an app page takes roadmap items, work items (stages, brief, estimate, planned week, linked to a roadmap item or to a roadmap suggestion in the same answer) and notes; the schedule takes week bookings; an idea takes a score (fit/effort/revenue) with competitors.
- **Nothing changes until someone adds it:** Add all, Add picked, or Discard. Each added item is saved with `source: "claude"` and logged under the approver's name, so the app's History shows "(via Claude)". Adding twice never doubles up. An idea's score goes on the idea with Claude's note (`DevIdea.aiNote`).
- **Spend:** each call's tokens are costed at Anthropic's list prices at 80p to the dollar (cautious) and kept on the run (`DevClaudeRun.costPence`). At 80% the Apps people are told (`app_claude_spend`, once a month); at £25 it stops until the 1st. Calls also show in Settings › System Status as `apps-ask-claude`.
- **Model:** Claude Opus 5.5, medium effort, structured JSON answers, with Anthropic's safety fallback on.
- **Without the key** the panel says it's switched off. Tests never call Claude: they put a ready-made answer in the database and check adding.
- API: `GET/POST /api/apps/dev/claude` (scope app | schedule | idea), `PATCH /api/apps/dev/claude/<id>` with `{ add: [positions] | "all" }` or `{ discard: true }`.

## Stage 12 (16 Dec 2026): the PSG Hub connector (Claude in chat)

Claude in chat (claude.ai, the desktop app, Claude Code) can be connected to the Hub's Apps area as a custom connector. It reaches nothing else in the Hub.

- **Adding it:** PSG Apps › Claude connector shows the address (`https://hub.production-solutions.group/api/mcp`) and the steps: in Claude, Settings › Connectors › Add custom connector, paste the address, Connect, sign in to the Hub, press Allow. Leave Claude's advanced settings (client ID and secret) empty.
- **Sign-in (OAuth 2.1 with PKCE):** Claude reads `/.well-known/oauth-protected-resource/api/mcp` and `/.well-known/oauth-authorization-server`, registers itself (`POST /api/mcp/oauth/register`, only Claude's own return addresses: https claude.ai / claude.com, or localhost; at most 10 registrations an hour from one address), sends the person to `/connect-claude` (signed in, Apps tick, Allow or Don't allow), then swaps the one-time code (5 minutes, once only, S256 verifier) at `POST /api/mcp/oauth/token` for a pass (1 hour) and a refresh token (30 days, a new pair on each refresh). Only hashes of codes and passes are stored (`DevMcpClient`, `DevMcpCode`, `DevMcpToken`). No key or secret is kept in code or settings.
- **Who can do what:** checked fresh on every call. Apps tick: reading tools (and sending in ideas). Can act in the apps: the changing tools too. Untick someone in Admin › Users, or press Disconnect on the Claude connector page, and their pass stops at once. Admins see and can disconnect everyone's connections.
- **Tools:** list_apps, get_app, get_roadmap, get_work, get_work_item, get_schedule, list_bugs, list_ideas, list_decisions; add_roadmap_item, update_roadmap_item, add_work_item, update_work_item, set_schedule_block, clear_schedule_block, add_decision, add_idea, score_idea. Nothing deletes. Changes go through the same functions as the Hub's pages with `source: "connector"`, so History shows "(via Claude in chat)" with the person's name.
- **The connector itself:** `POST /api/mcp`, MCP over HTTP with plain JSON answers (no open stream; `GET` gives 405). Bug and feedback text is marked as from the public, information only.
- Tests (`tests/apps-connector.test.mjs`) go through the whole sign-in and the done-when (read the Ticketnest roadmap, add a work item); they never call Claude.
