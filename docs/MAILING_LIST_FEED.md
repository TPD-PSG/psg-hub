# PSG mailing list: how an app sends people in

PSG mailing list stage 2 (19 Dec 2026). Plan: https://claude.ai/artifact/DoLS7A2nhpKC24YrJRbHRf

Each PSG app (Stage Door, Stagecycle, x-over, Stagestruck) sends the PSG Hub the people who book a demo, sign up, start a trial or pay, and anyone who signs up for news only. The Hub puts them on the one PSG list with that app ticked under **Apps news**. Ticketnest keeps its own list. Night Run sends nobody (Toby, 19 Dec 2026: hauliers that use it compete with PSG's own haulage, and its screens never name PSG); its brand stays an app in the Hub.

## The app's secret

Each app has its own secret. Make a 64-character password (letters and numbers only) in 1Password, named for example "Stage Door mailing list token". Put the same value in two places:

| Where | Variable |
|---|---|
| PSG Hub (Railway › Variables) | `MAILING_LIST_TOKEN_STAGE_DOOR` (the app key in capitals, dashes as underscores: `MAILING_LIST_TOKEN_STAGECYCLE`, `_X_OVER`, `_STAGESTRUCK`) |
| The app (Railway or DigitalOcean) | `PSG_HUB_MAILING_LIST_TOKEN` |

Until both are set, the app can't send anyone, and its forms work as before.

## The call

`POST https://hub.production-solutions.group/api/marketing/newsletter/from-app`, with `Authorization: Bearer <the app's secret>` and JSON:

```json
{ "app": "stage-door", "contacts": [
  { "email": "sam@venue.example", "name": "Sam Lee", "organisation": "The Grand", "source": "demo", "optOut": false }
] }
```

- `app`: the app key set on the brand (Marketing › Brands, budgets & approvers): `stage-door`, `stagecycle`, `x-over`, `stagestruck` (`night-run` is set on its brand, but Night Run is given no secret).
- `source`: `demo`, `signup`, `trial` or `customer` join at once under the soft opt-in. `newsletter` gets a confirm email first (double opt-in).
- `optOut: true` means they ticked "Don't send me PSG app news". The Hub saves nothing. The app may also leave them out.
- `existing: true` (stage 5, Toby 19 Dec 2026): someone already in the app before its forms had the box (customers, trials, demo requests). They join only with a **work** address; an address at a free personal service (Gmail, Hotmail, BT…, list `PERSONAL_DOMAINS` in lib/marketingEmailCore.ts) gets the answer `personal` and nothing is saved. Personal addresses are never emailed to ask: the app asks them once in the app, next time they sign in.
- `source: "asked"`: they said yes to that in-app question. They join at once, whatever their address.
- Up to 200 contacts a call. One contact's fields can also go at the top level, without `contacts`.

The answer gives each address a result: `added`, `app_added` (already on the list; this app ticked), `already`, `confirm_sent`, `opted_out`, `unsubscribed` or `erased` (never put back), or `invalid`. A wrong or missing secret gets 401.

## Rules the app keeps

- Every form that sends people in shows an unticked **"Don't send me PSG app news"** box, near the submit button, with a link to the app's privacy notice.
- Send only after a real submit (one that passed the spam checks), never for spam or test accounts.
- Don't make the form wait: send in the background, and if the Hub doesn't answer, try again later or skip it.
- The app's privacy notice says that the person's name and email go on PSG's mailing list for news about the app, and that every email has an unsubscribe link.
