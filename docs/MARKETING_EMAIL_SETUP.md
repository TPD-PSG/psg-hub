# Marketing › Email newsletters: setup

Stage 3a (6 Dec 2026). Newsletters are written on **Marketing › Email, Google & reviews**. The brand's approver approves each one. The live server then sends it through the Hub's Microsoft 365 mail, 30 emails every 5 minutes.

## 1. The mailbox it sends from (Railway › Variables)

| Variable | What |
|---|---|
| `MARKETING_NEWSLETTER_FROM` | The address newsletters come from, e.g. `news@production-solutions.group`. It must be a real Microsoft 365 mailbox (a shared mailbox is fine). The Hub's mail app must be allowed to send as it, in the same way as the Hub's usual sender. If this isn't set, newsletters come from the Hub's usual address. |
| `MARKETING_APPS_NEWSLETTER_FROM` | PSG mailing list (19 Dec 2026): the address app brands' newsletters come from, `news@production-solutions.app`. A shared mailbox the Hub's mail app may send as, like the one above. If it isn't set, app newsletters use `MARKETING_NEWSLETTER_FROM`. |

Nothing else is needed: the Hub's Microsoft mail (`AZURE_*`) is already set up on the live server. To stop all sending, set `MARKETING_POSTING` to `off`. This also stops social posting and ads.

Large lists: Microsoft 365 allows about 10,000 recipients a day per mailbox. At 30 every 5 minutes the Hub sends at most about 8,600 a day, so it stays under that. If the lists grow past a few thousand, move to a newsletter service. Only the `deliver` function in `lib/marketingEmail.ts` needs to change.

### The PSG mailing list (19 Dec 2026)

There is one PSG list. Its **PSG news** section holds the brands that aren't apps (PSG, TWS, Rentals & Crew). Its **Apps news** section holds the app brands, ticked as apps on Brands, budgets & approvers: Stage Door, Stagecycle, Night Run, x-over and Stagestruck. Every newsletter's footer links to **Choose which emails you get** (`/api/marketing/newsletter/preferences`). There people tick the sections and apps they want, or unsubscribe from everything, without signing in. Ticking something after unsubscribing counts as fresh agreement and is recorded as "Chose on their email preferences page". Plan: https://claude.ai/artifact/DoLS7A2nhpKC24YrJRbHRf

## 2. Who can be on a list

The Hub enforces these rules when someone is added and again when each email is sent:

- **Website sign-up.** They get an email to confirm, and only after they click it are they on the list (double opt-in).
- **Added in the Hub.** You must write how and when they agreed (e.g. "Ticked the box at the ABTT show, 12 June"). Only add people who said yes.
- **Existing client contacts (soft opt-in).** People at clients who have bought similar services from us. Add a client's contacts only to a brand they'd expect to hear from (e.g. a venue that hired kit from Rentals onto the Rentals list, not every brand). Never use a bought or borrowed list.
- **Unsubscribe.** Every email has an unsubscribe link. It works at once, for every brand. An import never puts someone back, and they can't be added again by hand: only they can sign up again.
- **Erasure.** An admin can **Erase** someone who asks to be forgotten. Their name and address go. Only a one-way fingerprint stays, so an import can't add them back.

Every footer says why they get it, gives the unsubscribe link, and shows privacy@production-solutions.group and the ICO number ZB885209.

## 3. The sign-up form on a brand's website

Pick the brand at the bottom of the tab and copy the form. It posts to `https://hub.production-solutions.group/api/marketing/newsletter/signup` with these fields:

| Field | |
|---|---|
| `email` | required |
| `name` | optional |
| `brand` | the brand's number (in the copied form). Not needed if the page is on the brand's own website as set on Brands, budgets & approvers. |
| `website` | hidden and left empty: it catches bots |
| `startedAt` | filled in by the form's one line of script: anything sent within 2 seconds is a bot |

A plain form shows the visitor a "check your email" page. A site that sends JSON gets `{ ok, message }` back. Each address may sign up 5 times an hour.
