# Marketing: press releases and the media list (stage 3d-2)

Marketing › Competitors, PR & bids › Press releases.

## How it works

1. Write a release, or open **Draft it with the bot**, type the facts (who, what, where, when, and any quotes word for word with who said them) and press **Draft it**. The bot uses only those facts and never writes a quote. Check every word.
2. Set an embargo time if needed (the email then says EMBARGOED UNTIL … (UK) and the subject starts "EMBARGOED:"), and a press contact line.
3. Tick who gets it, or leave all unticked for everyone on that brand's media list.
4. **Send me a test** to see it in your inbox. **Copy as text** gives a plain version for portals.
5. The brand's approver (or an admin, if the brand has none named) presses **Approve and send**. Within five minutes the live Hub emails each journalist on their own, 30 a time, from the newsletter mailbox. Opens aren't tracked.
6. **Stop sending** stops anything not yet sent.

## The media list

Each journalist needs a note of why they'd want our releases (that's our legitimate interest under UK GDPR / PECR for work contacts). Every release has an Unsubscribe link: opening it shows a button, pressing it takes them off every brand's list at once, and they're never sent another release. To put someone back on, they have to ask, and you edit them.

## Setup (Toby)

- Uses the same `MARKETING_NEWSLETTER_FROM` mailbox as newsletters (Railway Variables). Without it, releases come from the Hub's normal sender.
- Claude drafting needs `ANTHROPIC_API_KEY` (already set on the live server).
- Turn the sending off with `MARKETING_POSTING=off`, like the other marketing jobs.
