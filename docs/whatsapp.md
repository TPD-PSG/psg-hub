# WhatsApp notifications from the Hub

The Hub can send chosen notifications by WhatsApp as well as in the Hub (the bell), such as a TWS build being
confirmed, an incident reported, or a task assigned. It's built and ready; it starts sending once the steps below are done.

Three things have to be true for a message to go:

1. The two WhatsApp settings are on the server (step 4).
2. The person gets that notification by WhatsApp: they ticked it in **My notifications → Settings**, or it's on by
   default in **Admin → Hub Settings → Notifications** (nothing is, to start with).
3. The person has added their mobile number and ticked **Send me WhatsApp messages** in **My notifications → Settings**.

There's a monthly limit (500 messages to start, changeable in Hub Settings) so a mistake can't run up a bill.
Every message, sent or failed, is logged without the phone number or the text. If WhatsApp is down or refuses a
message, the Hub notification still arrives as usual.

It uses Meta's **WhatsApp Business Cloud API**, the same as x-over. Meta charges per conversation; check Meta's current UK prices.

## 1. The WhatsApp Business account and number (Toby)

The Hub can use the same Meta Business account as x-over, but it needs its **own phone number**, so messages
come from "PSG Hub" and not "x-over".

1. Go to developers.facebook.com → **My apps → Create app → Business**, name it "PSG Hub", and add the **WhatsApp** product
   (or add a second number to the x-over app's WhatsApp account).
2. Under **WhatsApp → API setup**, add a phone number that isn't already on WhatsApp (a new SIM or a landline that can
   take a call). Set the display name to **PSG Hub**; Meta checks it.
3. Note the **Phone number ID** shown on that page (a long number). It isn't secret.

## 2. Get the message wording approved

WhatsApp only lets a business start a conversation with wording Meta has approved (a "template").
Under **WhatsApp → Message templates → Create template**:

- **Category:** Utility
- **Name:** `hub_update`
- **Language:** English (UK)
- **Body:**

  ```
  PSG Hub: {{1}}

  {{2}}

  You get these because you switched on WhatsApp messages in the PSG Hub.
  ```

- **Sample for {{1}}:** `Build confirmed: The Tempest`
- **Sample for {{2}}:** `TWS-0042 · opens 3 March https://hub.production-solutions.group/spaces/tws/jobs/42`

The Hub fills `{{1}}` with the notification's heading (up to 60 characters) and `{{2}}` with the details and a link
to open it in the Hub (up to 300 characters). Approval usually takes minutes to a day. If you use a different name
or language, add `WHATSAPP_TEMPLATE` or `WHATSAPP_LANGUAGE` (default `en_GB`) in step 4 too.

## 3. Make a permanent access token

The token on the API setup page only lasts 24 hours, so make a permanent one:

1. business.facebook.com → **Settings → Users → System users → Add**: name it "PSG Hub", role **Admin**.
2. **Add assets**: give it the PSG Hub app (full control) and the WhatsApp account (full control).
3. **Generate new token**: choose the PSG Hub app, set it to never expire, and tick
   `whatsapp_business_messaging` and `whatsapp_business_management`.
4. Copy the token straight into Railway (next step). Don't paste it anywhere else.

## 4. Turn it on in the Hub

In Railway: open the Hub's service → **Variables → New Variable**, and add:

| Name | Value |
| --- | --- |
| `WHATSAPP_PHONE_NUMBER_ID` | the phone number ID from step 1 |
| `WHATSAPP_TOKEN` | the permanent token from step 3 |

Railway redeploys. Leave them unset and the Hub simply doesn't send WhatsApp messages; everything else carries on.

## 5. Choose what goes, and check it

1. In **My notifications → Settings**, add your mobile number and tick **Send me WhatsApp messages**.
2. In **Admin → Hub Settings → WhatsApp**, it should now say **Set up**. Click **Send me a test**; it should arrive within a minute.
3. Set the monthly limit and click **Save limit**. If some notifications should go by WhatsApp for everyone by default, tick
   them in **Notifications** above it (this only affects people added from then on; everyone else chooses for themselves).
4. Tell people they can switch it on in **My notifications → Settings**.

If the test doesn't arrive, **Latest failures** in the WhatsApp section shows `WhatsApp said <status>`: 401 means the
token is wrong or expired; 404 or a template error means the name or language doesn't match what Meta approved.

## 6. Crew availability checks (last-minute jobs)

On a crew job's **Ask people**, tick **Also send by WhatsApp** (it starts unticked) and the Hub WhatsApps each
person picked, at the mobile on their crew record, as well as emailing them. The message has three buttons:
**Yes, I'm free**, **Can't do it** and **Stop WhatsApps**. A tap answers the offer straight away (the PM is told,
the same as when they use their link); Stop means they're never WhatsApped again; anything they type goes on the
offer as their note.

**Set up (12 Dec 2026):** the number is 020 7362 9000 (phone number ID `1552426324615138`), on the prodsolgroup
WhatsApp account. The wording is the template **`crew_availability`** (English UK, submitted as Utility). If Meta
files it as Marketing or rejects it, ask for a review in Business Support Home: these are work-availability notices to
our own crew directory, only sent when a PM picks them for a job.

For the buttons to come back to the Hub:

1. Railway → Hub service → **Variables**, one at a time:
   - `WHATSAPP_APP_SECRET`: the PSG Hub app's **App secret** (developers.facebook.com → PSG Hub → App settings → Basic → Show).
   - `WHATSAPP_VERIFY_TOKEN`: any long random phrase you make up (it only has to match step 2).
2. developers.facebook.com → PSG Hub → **WhatsApp → Configuration → Webhook → Edit**:
   - Callback URL: `https://hub.production-solutions.group/api/crew-offer/whatsapp`
   - Verify token: the same phrase as `WHATSAPP_VERIFY_TOKEN`
   - Click **Verify and save**, then under **Webhook fields** subscribe to **messages**.

Optional: `WHATSAPP_CREW_TEMPLATE` if the template is ever renamed (default `crew_availability`).
