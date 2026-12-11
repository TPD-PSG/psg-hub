# PSG Hub and TWS Hub: TestFlight, Google testing and the stores

Stage 9 of `docs/APP_PLAN.md`. Everything in the code is ready. These are the steps only PSG can do,
in order. The apps can't be built for phones until step 2 is done, and can't go to testers until the
store accounts are approved (step 1).

## 1. Store accounts (waiting for approval, 9 Dec 2026)

- **Apple Developer Program**, as an organisation (needs the D-U-N-S number). When approved, sign in
  to App Store Connect and make two apps (My Apps › + › New App):
  - **PSG Hub**: bundle ID `group.productionsolutions.hub`, SKU `psg-hub`
  - **TWS Hub**: bundle ID `group.productionsolutions.tws`, SKU `tws-hub`
  Each app's page shows its **Apple ID** (a number): paste it into `mobile/eas.json` in place of
  `FILL_IN_PSG_APP_STORE_ID` / `FILL_IN_TWS_APP_STORE_ID`.
- **Google Play Console**, as an organisation. When approved, make two apps with the same names.
  Package names are the same as the bundle IDs above. For automatic uploads, make a Google service
  account with access to the Play Console and upload its key to Expo (`npx eas-cli credentials`,
  Android › Google Service Account). Don't put the key file in the repo or in OneDrive.

**Apple: unlisted distribution (Toby, 9 Dec 2026).** The apps are only for PSG's own staff, crew and
freelancers, with no way to sign up, so both go out as **unlisted apps**: in the App Store but not in
search, browse or charts, installed from a direct link. Steps:
1. Upload the first version and send it for review as normal (step 3 onwards).
2. On Apple's developer site, fill in the **Unlisted App Distribution** request form for each app
   (say it's for PSG's own staff, crew and freelancers, who sign in with their Hub login).
3. Once Apple agrees and the app is published, copy each app's App Store link and share it (email,
   WhatsApp, a QR code in the workshop, or in the Hub). Updates then arrive like any other app.

Google Play: a normal listing (no such rule there).

## 2. Expo (the build service): once

**Done 10 Dec 2026:** organisation `production-solutions-group`; projects psg-hub (4be23cbd-…) and tws-hub (3e6571ed-…), IDs and owner in `mobile/app.config.ts`. Steps 1 and 2 below are done; step 3 (push) waits for the store accounts.

1. Make a free Expo account for PSG (an organisation, e.g. `production-solutions-group`) at expo.dev.
   Put its name in `mobile/app.config.ts` as `owner`.
2. In `mobile/`: `npx eas-cli login`, then `npx eas-cli init` (PSG Hub) and
   `APP_VARIANT=tws npx eas-cli init` (TWS Hub). Each prints a project ID: paste them into
   `mobile/app.config.ts` (`projectId` for psg and for tws).
3. Push notifications:
   - iPhone: let Expo make the Apple push key when it first asks during an iPhone build.
   - Android: make a free Firebase project with two Android apps (the two package names above).
     Download each app's `google-services.json` and add it in expo.dev › the project › Environment
     variables as a **file** variable: `GOOGLE_SERVICES_PSG` (PSG Hub project) and `GOOGLE_SERVICES_TWS`
     (TWS Hub project). Then in Firebase › Project settings › Service accounts, make a key and upload
     it in expo.dev › Credentials › Android › FCM V1. Don't keep these files in the repo or OneDrive.

## 3. Pilot builds (about two weeks)

In `mobile/`:

- `npm run build:psg` and `npm run build:tws`: builds both phones in Expo's cloud (about 20 minutes).
  Store builds always use the live Hub.
- `npm run submit:psg` and `npm run submit:tws`: sends the newest build to TestFlight (iPhone) and
  Google Play internal testing.
- Add the pilot group: App Store Connect › TestFlight › Internal or External testers (by email);
  Play Console › Testing › Internal testing › Testers (by email). Pilot testers sign in with their own
  Hub email, as normal.

## 4. Review login (Apple and Google)

1. In Railway › Variables add `APP_REVIEW_CODE` = any six figures (keep it in 1Password).
2. In the Hub: Admin › Hub settings › Phone app review login › **Make the sample logins**. Press
   **Remake the sample data** before each new version goes for review, so its dates are current.
3. In each store's review notes, give:
   - PSG Hub: email `psg-review@app-review.invalid`, code: the six figures.
   - TWS Hub: email `tws-review@app-review.invalid`, same code.
   - Note: "Type the email, press Email me a sign-in code, then type the code above. This login only
     sees sample data. Location (at clock-in) and the camera are optional."
   The review logins see only their sample crew job or sample workshop, and the Hub refuses them
   every other list (venues, suppliers, people, Ask).

## 5. Store listings

| | PSG Hub | TWS Hub |
|---|---|---|
| Subtitle (30) | Shows, crew and approvals | The workshop on your phone |
| Category | Business | Business |
| Price | Free | Free |
| Age rating | 4+ (Everyone) | 4+ (Everyone) |
| Privacy policy | https://hub.production-solutions.group/privacy | same |
| Support URL | FILL IN (a support page or contact page) | same |

**PSG Hub description**

> PSG Hub is the phone app for Production Solutions Group's staff and crew. Sign in with your Hub email.
>
> Crew and freelancers: see your shifts, accept or turn down work, clock in and out, check your hotel,
> say when you're free, put in expenses with a photo of the receipt, and see your pay and invoices.
> Read and sign show documents and toolbox talks, and report an incident.
>
> Office and production managers: approve invoices, POs, expenses, holiday and worked times, fill
> crew places, see your shows and today's crew, and snap a supplier invoice.
>
> Works with no signal: what you last saw stays on the phone, and what you do is sent when you're back
> online. For PSG staff, crew and freelancers only.

**TWS Hub description**

> TWS Hub is the phone app for The Workshop's team and freelancers. Sign in with your Hub email.
>
> Clock in on a build and see who's in. See your work for today and the week, with drawings,
> materials, machines and checklists, and mark pieces done. Scan a scenery label to see the piece,
> its weight and loading position, and mark it loaded. Do pre-use machine checks, see your
> inductions, and report an incident. Build leads confirm days worked; freelancers see offers, pay
> and invoices.
>
> Works with no signal. For The Workshop's team and freelancers only.

Keywords (Apple, 100 characters), PSG Hub: `theatre,crew,production,touring,shifts,timesheet,events,staging`.
TWS Hub: `workshop,scenery,set,build,theatre,carpentry,timesheet,scenic`.

**Screenshots**: iPhone 6.9" (1320 × 2868) — at least 3, up to 10; Android phone — at least 2. Take them
after the pilot, signed in as the review login (sample data only, never real shows or people).

## 6. Privacy answers

**Apple (App Privacy):** tracking: **No**. Data collected, all **linked to the person**, all for
**App functionality** only:
- Contact info: name, email address, phone number
- Location: precise location (only at clock-in and out, optional)
- User content: photos, other user content (signatures, notes, incident reports)
- Financial info: other financial info (bank details, for crew and freelancers who enter them)
- Identifiers: user ID, device ID (the push notification token)

**Google (Data safety):** collected, not shared, encrypted in transit, people can ask for deletion
(by the email on the privacy page). Same list as above: personal info (name, email, phone), location
(precise, optional), photos, files and docs, financial info (bank details), app activity (in-app
actions), device or other IDs.

**Privacy page:** filled in 10 Dec 2026 (company, address, contact and how long records are kept, all as in the Hub's own terms; hosting). The Hub was hosted on Railway in the United States (Virginia); on 11 Dec 2026 it and its three cron jobs moved to Railway's **EU West (Amsterdam, Netherlands)** region, and the page now says so. Still to check: where the Cloudflare R2 bucket (files and backups) is kept.

## 7. Publish

After the pilot and its fixes: `npx eas-cli build --profile psg-production --platform all` (and
tws-production), `npx eas-cli submit --profile psg-production --platform all --latest`, then send for
review in App Store Connect and Play Console.
