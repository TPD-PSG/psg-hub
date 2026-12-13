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
| `APPS_FEED_TOKEN_STAGE_DOOR` | Stage Door | https://stage-door.app/api/integrations/psg-hub/overview |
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
