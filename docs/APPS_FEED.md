# PSG Apps feed (the Apps space)

The Hub's **Apps** space (`/apps`, 13 Dec 2026) shows PSG's own software at a glance: support, requests and billing
from x-over, Stage Door, Stagecycle and Nightrun (Stagestruck is listed as being built; see below). The Hub calls each app server to server; the apps never call
the Hub. Read-only both ways. Hub side: `lib/appsFeed.ts` (fetching, 60-second cache, who may look) and
`lib/appsFeedCore.ts` (the contract's types, checking replies, merging, totals; plain, so Finance can use it later).
Tests: `tests/apps-space.test.mjs`.

## Setting up the space

PSG Apps is its own space (like PSG Rentals & Crew and The Workshop Stoke), listed under **Spaces** in the sidebar.
Switch it on in **Admin › Hub settings**: pick a company → **Space** → **Switch the space on** → kind **Apps**. It
lives at `/spaces/<slug>` with its own menu (Home, Inbox, Customers, Failed payments, Health, Revenue, New account,
Summary emails; `lib/appsSpaceNav.ts`) and PSG's navy look with the company's colour as the accent. `/apps` takes
you to the first Apps space; with none switched on, admins see how to switch one on. Search ("apps", "stagecycle"…)
still finds `/apps`. The space's pages are under `app/spaces/[slug]/` (home) and `app/spaces/[slug]/apps/*`.

## Who sees it

Admins always. PSG staff (`member`) only with **Apps** ticked in Admin › Users › (edit a user) › Module Access.
Never on by default; clients, freelancers and crew never. `canSeeApps(role, permissions)` in `lib/permissions.ts`.
An Apps space is shown (sidebar, home cards, `spacesFor`, `canSeeSpace`) only to people who can see Apps, on top of
the usual space rules (company limits). Every page and `/api/apps/*` route re-reads the role and permissions from the
database on every request.

Two sub-ticks under Apps (shown once Apps is ticked; unticking Apps clears them):

- **Can act in the apps** (`appsManage`, `canManageApps`): create accounts, reply to support, approve and decline,
  account actions (extend trial, suspend, change plan, resend invite).
- **Can sign in to customer accounts when they allow it** (`appsSupportSignIn`, `canSupportSignIn`): "Sign in to
  help" on a customer's account, only while the customer has switched on "Let PSG support sign in" in the app.

Admins have both.

## Setup (Hub environment variables)

Each token is the same value as that app's own `PSG_HUB_FEED_TOKEN` (at least 32 characters; `openssl rand -hex 32`).

| Variable | App | Feed |
| --- | --- | --- |
| `APPS_FEED_TOKEN_XOVER` | x-over | https://www.x-over.app/api/integrations/psg-hub/overview |
| `APPS_FEED_TOKEN_STAGE_DOOR` | Stage Door | https://www.stage-door.app/api/integrations/psg-hub/overview |
| `APPS_FEED_TOKEN_STAGECYCLE` | Stagecycle | https://www.stagecycle.app/api/integrations/psg-hub/overview |
| `APPS_FEED_TOKEN_NIGHTRUN` | Nightrun | https://www.night-run.app/api/integrations/psg-hub/overview |
| `APPS_FEED_TOKEN_STAGESTRUCK` | Stagestruck (once live) | https://www.stage-struck.app/api/integrations/psg-hub/overview |

Optional, for local testing only: `APPS_FEED_URL_XOVER`, `APPS_FEED_URL_STAGE_DOOR`, `APPS_FEED_URL_STAGECYCLE`,
`APPS_FEED_URL_NIGHTRUN` replace the app's base address (e.g. `http://localhost:3001`).

Stagestruck (`stagestruck`, Stage teal `#1FA6A0`, https://www.stage-struck.app) is in the list as **being built**:
see [Apps being built](#apps-being-built-no-feed-yet). Its variables, once it's live, are `APPS_FEED_TOKEN_STAGESTRUCK`,
`APPS_ADMIN_TOKEN_STAGESTRUCK` and (local testing) `APPS_FEED_URL_STAGESTRUCK`.

An app with no token, a refusal (e.g. 401, 503) or no answer within 6 seconds shows as **Not connected** with the
reason ("Token not set in the Hub", "App returned 401", "Timed out"); the other apps carry on. Answers are kept for
60 seconds per app; **Refresh** on the page asks again straight away.

## Apps being built (no feed yet)

An app in `APPS` (`lib/appsFeedCore.ts`) with `stage: "building"` has no Hub feed yet. Today that's Stagestruck,
whose build step 11 ("PSG admin overview") adds the feed. For such an app the Hub:

- **never calls it**: no overview, health, look-up, item, action, account, options or support-session request
  (`feedPlan()` returns `{ building: true }`; `appByKey`/`appOf` don't find it, so `/api/apps/stagestruck/*`
  answers "No such app"; `LIVE_APPS` drives look-up). Tokens set for it are ignored.
- shows its card (space home, Health, Finance › App revenue, the summary email's table) as **Being built** with
  "Connects to the Hub when its PSG admin step is built.", no admin link and no **New account** button;
- leaves it out of the totals, "X of N live apps connected", recurring "partial", the inbox filter, failed
  payments, look-up, New account and the summary email's "app down" lines;
- still shows its colour in the space header band.

**Flipping it live** (when the app ships `GET /api/integrations/psg-hub/overview` etc. with its
`PSG_HUB_FEED_TOKEN` / `PSG_HUB_ADMIN_TOKEN`): delete `stage: "building"` from its line in `APPS`, set
`APPS_FEED_TOKEN_STAGESTRUCK` (= the app's `PSG_HUB_FEED_TOKEN`) and `APPS_ADMIN_TOKEN_STAGESTRUCK` (= its
`PSG_HUB_ADMIN_TOKEN`, different from the feed token) on the Hub, and deploy. It then behaves exactly like the
other four. Add a new app the same way: a line in `APPS` (and its key in `AppKey`), `stage: "building"` until its
feed exists.

## The call

`GET {APP_BASE}/api/integrations/psg-hub/overview` with `Authorization: Bearer <token>`, no cache, no redirects.
The reply (contract v1: money in integer pence GBP, dates ISO 8601) is typed as `Overview` in `lib/appsFeedCore.ts`:
`version: 1`, `app` (x-over | stage-door | stagecycle | nightrun | stagestruck), `generatedAt`, `adminUrl`, `inbox` (max 50: `id`, `kind` support | idea | request | signup |
fault | suggestion, `title`, `status`, `from?`, `createdAt`, `url`), `counts` (2–6 headline numbers), `customers`
(paying, trial, total, newThisMonth), `money` (`recurringPence` monthly ex VAT or null, `thisMonth` and the last 6
`months` of billed/paid/owed/failed inc VAT, `note?`) and optional `extra` panels (e.g. Nightrun's own haulage).

The reply is untrusted: anything not matching the contract is dropped, text is shown as plain text, and links are
used only if they are `https://` on that app's own host.

## New account (create customer accounts in the apps)

Each app card (and the space's New account page) has **New account** for admins and PSG staff with **Can act in
the apps**. The form is
built from the app's own options; the app creates the account with its own staff logic (welcome email, rules,
billing). Hub side: `lib/appsAccountsCore.ts` (contract types, checking the form and the app's replies; plain) and
`lib/appsAccounts.ts` (calls, who may, logging). Routes: `GET /api/apps/{key}/options`,
`POST /api/apps/{key}/accounts`; both re-read the role and permissions from the database.

- The Hub checks the form against the app's options before sending, adds `requestedBy` (the Hub user's name and
  email, from the database) and passes the browser's `requestId` (the same for a repeat of the same form, so a
  double click or a retry after a time-out makes one account). 10-second time-out, no cache, no redirects.
- The app's reply is untrusted: only its `error`/`message` text is shown, and its `url` only if it's `https://` on
  that app's own host.
- Every attempt is recorded in the `AppAccountLog` table (who, app, type, company, contact email, ok/error, the
  app's status and the new account's id), including ones the Hub refused before sending.

Calls: `GET {APP_BASE}/api/integrations/psg-hub/accounts/options` and `POST {APP_BASE}/api/integrations/psg-hub/accounts`
with `Authorization: Bearer <admin token>` (contract v1: types `AccountOptions`, `CreateBody`, `CreateOk`/`CreateErr`).

### Setup (admin tokens)

A separate secret from the feed: each Hub variable is the same value as that app's `PSG_HUB_ADMIN_TOKEN` (at least
32 characters, `openssl rand -hex 32`), and it **must differ from the feed token** (`PSG_HUB_FEED_TOKEN` /
`APPS_FEED_TOKEN_*`); an app refuses an admin token equal to its feed token.

| Hub variable | App | App variable |
| --- | --- | --- |
| `APPS_ADMIN_TOKEN_XOVER` | x-over | `PSG_HUB_ADMIN_TOKEN` |
| `APPS_ADMIN_TOKEN_STAGE_DOOR` | Stage Door | `PSG_HUB_ADMIN_TOKEN` |
| `APPS_ADMIN_TOKEN_STAGECYCLE` | Stagecycle | `PSG_HUB_ADMIN_TOKEN` |
| `APPS_ADMIN_TOKEN_NIGHTRUN` | Nightrun | `PSG_HUB_ADMIN_TOKEN` |
| `APPS_ADMIN_TOKEN_STAGESTRUCK` | Stagestruck (once live) | `PSG_HUB_ADMIN_TOKEN` |

The `APPS_FEED_URL_*` overrides apply here too. Without a token the form says so and isn't shown.

## Acting in the apps (wave 2)

Hub side: `lib/appsActionsCore.ts` (contract types, checking replies and actions; plain) and `lib/appsActions.ts`
(calls and logging). All with the admin token, 10 seconds, no cache, no redirects; replies untrusted; `requestedBy`
from the database; the browser's `requestId` is the same for a repeat of the same request (idempotent).

| Hub route | Who | App endpoint |
| --- | --- | --- |
| `GET /api/apps/{key}/items/{id}` | Apps | `GET items/{id}` (body, thread, actions; actions only shown to Can act) |
| `POST /api/apps/{key}/actions` | Can act | `POST actions` (checked against the item's or account's actions first) |
| `GET /api/apps/lookup?q=` | Apps | `GET lookup?q=` on all four apps at once; same email/company across apps grouped |
| `GET /api/apps/{key}/accounts/{id}` | Apps | `GET accounts/{id}` |
| `POST /api/apps/{key}/support-session` | Can sign in | `POST support-session` (reason required; only if `supportAccess.allowed`; link used only if on the app's own host, opened in a new tab) |
| `GET /api/apps/health` | Apps | `GET health` with the **feed** token, kept 60 s |

Every action and support sign-in is recorded in the `AppActionLog` table (who, app, action, target, text, values,
ok/error, the app's status and message), including ones the Hub refused before sending.

**Failed payments**: the feed's optional `failedBills` show on Home and the Failed payments page. Every five minutes
(`instrumentation.ts`, live server only) the Hub notifies every Apps viewer of each new failed bill (notification kind
`app_failed_payment`, "PSG Apps"; Hub and email by default, each person's choice in My notifications › Settings).
What was already notified is kept in the `Setting` row `apps.failedBillsNotified`; the first time an app is read
connected its existing bills are only remembered.

**Summary emails**: daily (weekdays) and weekly (Mondays) at 07:30 London, from the same five-minute job, sent with
the Hub's Microsoft 365 sender. Each person chooses on the space's Summary emails page (stored in `Setting`
`apps.summaryPrefs.<userId>`); off by default except admins, who get the daily one. "Send me a test now" sends today's.
When each last went is in `Setting` `apps.summaryLast` (so a restart doesn't send twice).

**Finance › App revenue** (Reports & Sage): each app's billed, paid, owed and failed by month for six months, and
recurring; anyone with Finance (view only too), no Apps tick needed. `lib/appsRevenueCore.ts` has the extension
point (`AppPayout`) for customer payouts later; none are built.
