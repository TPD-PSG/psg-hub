# Microsoft Teams notifications from the Hub

The Hub can send notifications to Teams in two ways. Both are built and ready.

- **To a person.** A "PSG Hub" app in Teams sends them a message with a button to open it in the Hub. Each person
  chooses which notifications come this way: **Teams** ticks in **My notifications → Settings**. It's for staff on
  our Microsoft 365. People are matched to their Hub account by email, so there's nothing for them to type.
- **To a channel.** A Teams channel gets the notifications an admin ticks for it, once each (for example, every
  serious incident to the H&S channel). This needs no Azure setup: see part B.

Both are free. Every message is logged, without its text, and failures show in **Hub Settings → Microsoft Teams**.

## A. Messages to people (once, about 20 minutes)

### 1. Make the bot (done 5 Dec 2026)

PSG has no Azure subscription, so the bot is made in the **Teams Developer Portal** instead (free):

1. dev.teams.microsoft.com → **Tools → Bot management → New bot** → name it `PSG Hub`.
2. **Configure → HTTPS endpoint:** `https://hub.production-solutions.group/api/teams/messages` → **Save**.
3. **Channels:** Microsoft Teams ticked.
4. **Client secrets → Add a client secret for your bot** → copy it straight into Railway (next step). Put a
   reminder in the calendar to renew it before it runs out.

The bot's ID is on the Bot management list (it isn't secret). PSG's is `357db0af-961f-4edf-91d0-960aabc26941`.
A Developer Portal bot is multi-tenant, so the Hub signs it in through the Bot Framework (the default). If it's
ever remade as a single-tenant Azure Bot instead, also add `TEAMS_BOT_TENANT` = our tenant ID in Railway.

### 2. Turn it on in the Hub

In Railway: open the Hub's service → **Variables → New Variable**, and add:

| Name | Value |
| --- | --- |
| `TEAMS_BOT_APP_ID` | the bot's ID from step 1 |
| `TEAMS_BOT_APP_SECRET` | the client secret value from step 1 |

The Hub already has `AZURE_TENANT_ID` (for email), which Teams uses too. Railway redeploys.

### 3. Add the app to everyone's Teams

1. In the Hub: **Admin → Hub Settings → Microsoft Teams → Download the Teams app** (`psg-hub-teams.zip`).
2. Go to admin.teams.microsoft.com → **Teams apps → Manage apps → Upload new app** → choose the zip.
3. **Teams apps → Setup policies → Global (Org-wide default)** → **Installed apps → Add apps** → PSG Hub → **Save**.
   Teams adds it for everyone over the next few hours. (Or skip this and let people add it themselves: Apps → Built for
   your org → PSG Hub.)

When the app arrives in someone's Teams, it connects them and says hello. If the Hub has no account with their email,
it tells them.

### 4. Check it

Open the PSG Hub app in your own Teams and say hello. In **Hub Settings → Microsoft Teams** click **Send me a test**.
Then tick **Teams** for something in **My notifications → Settings**.

If something doesn't work, **Latest failures** shows `Teams said <status>` (401 or 403 usually means the secret is
wrong or has run out) or `Teams sign-in said <status>` (the app ID or secret is wrong).

## B. Posts to a channel (a few minutes per channel, no Azure needed)

1. In Teams, go to the channel → **⋯** → **Workflows** → **Post to a channel when a webhook request is received** →
   name it "PSG Hub" → **Next** → check the team and channel → **Add workflow**.
2. Copy the link it shows. Treat it like a password: anyone with it can post in that channel.
3. In the Hub: **Admin → Hub Settings → Microsoft Teams → + Add a channel**. Give it a name, paste the link,
   tick the notifications it should get, then **Add channel**. Click **Test** to check a message arrives.

Channel posts go to everyone in the channel, whatever their own settings, so choose channels and notifications with
that in mind (an incident's description, for example, would be seen by the whole channel).
