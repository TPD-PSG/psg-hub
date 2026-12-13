# PSG Apps feed (the Apps space)

The Hub's **Apps** space (`/apps`, 13 Dec 2026) shows PSG's own software at a glance: support, requests and billing
from x-over, Stage Door, Stagecycle and Nightrun. The Hub calls each app server to server; the apps never call
the Hub. Read-only both ways. Hub side: `lib/appsFeed.ts` (fetching, 60-second cache, who may look) and
`lib/appsFeedCore.ts` (the contract's types, checking replies, merging, totals; plain, so Finance can use it later).
Tests: `tests/apps-space.test.mjs`.

## Who sees it

Admins always. PSG staff (`member`) only with **Apps** ticked in Admin › Users › (edit a user) › Module Access.
Never on by default; clients, freelancers and crew never. `canSeeApps(role, permissions)` in `lib/permissions.ts`;
the page and `GET /api/apps/overview` re-read the role and permissions from the database on every request.

## Setup (Hub environment variables)

Each token is the same value as that app's own `PSG_HUB_FEED_TOKEN` (at least 32 characters; `openssl rand -hex 32`).

| Variable | App | Feed |
| --- | --- | --- |
| `APPS_FEED_TOKEN_XOVER` | x-over | https://www.x-over.app/api/integrations/psg-hub/overview |
| `APPS_FEED_TOKEN_STAGE_DOOR` | Stage Door | https://www.stage-door.app/api/integrations/psg-hub/overview |
| `APPS_FEED_TOKEN_STAGECYCLE` | Stagecycle | https://www.stagecycle.app/api/integrations/psg-hub/overview |
| `APPS_FEED_TOKEN_NIGHTRUN` | Nightrun | https://www.night-run.app/api/integrations/psg-hub/overview |

Optional, for local testing only: `APPS_FEED_URL_XOVER`, `APPS_FEED_URL_STAGE_DOOR`, `APPS_FEED_URL_STAGECYCLE`,
`APPS_FEED_URL_NIGHTRUN` replace the app's base address (e.g. `http://localhost:3001`).

An app with no token, a refusal (e.g. 401, 503) or no answer within 6 seconds shows as **Not connected** with the
reason ("Token not set in the Hub", "App returned 401", "Timed out"); the other apps carry on. Answers are kept for
60 seconds per app; **Refresh** on the page asks again straight away.

## The call

`GET {APP_BASE}/api/integrations/psg-hub/overview` with `Authorization: Bearer <token>`, no cache, no redirects.
The reply (contract v1: money in integer pence GBP, dates ISO 8601) is typed as `Overview` in `lib/appsFeedCore.ts`:
`version: 1`, `app`, `generatedAt`, `adminUrl`, `inbox` (max 50: `id`, `kind` support | idea | request | signup |
fault | suggestion, `title`, `status`, `from?`, `createdAt`, `url`), `counts` (2–6 headline numbers), `customers`
(paying, trial, total, newThisMonth), `money` (`recurringPence` monthly ex VAT or null, `thisMonth` and the last 6
`months` of billed/paid/owed/failed inc VAT, `note?`) and optional `extra` panels (e.g. Nightrun's own haulage).

The reply is untrusted: anything not matching the contract is dropped, text is shown as plain text, and links are
used only if they are `https://` on that app's own host.

## New account (create customer accounts in the apps)

Each app card has **New account** for admins and PSG staff with **Apps** and its sub-tick **Can create accounts
in the apps** (`appsCreate` in the user's permissions; `canCreateAppAccounts` in `lib/permissions.ts`). The form is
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

The `APPS_FEED_URL_*` overrides apply here too. Without a token the form says so and isn't shown.
