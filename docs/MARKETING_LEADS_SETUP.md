# Marketing leads: website form and enquiries inbox

Leads appear in the Hub under **Marketing › Campaigns & leads**. They come from three places.

## 1. The website's enquiry form

The form posts to `https://hub.production-solutions.group/api/marketing/enquiry`. No sign-in is needed. It accepts JSON or a normal form post.

| Field | Needed? | Notes |
|---|---|---|
| `name` | yes | |
| `email` or `phone` | one of them | |
| `organisation` (or `company`) | no | |
| `message` (or `enquiry`) | no | |
| `page` | no | defaults to the page the form was on |
| `channel` (or `utm_source`) | no | how they found us, e.g. LinkedIn |
| `campaignId` | no | a Hub campaign id |
| `brand` | see below | the Hub brand id |
| `website` | never fill in | a hidden field: anything typed here marks the post as a bot |
| `startedAt` | no | when the form was opened, in milliseconds; posts sent within 2 seconds count as bots |

**Which brand.** If the brand's website is set in Brands, budgets & approvers and the form posts from that site, the Hub knows the brand. Otherwise, send `brand`.

**Limits.** Each address can send 5 an hour. Bots get the same "ok" reply as people, but no lead is made.

## 2. The enquiries inbox

To turn this on, set two Railway variables (Variables tab of the web service):

- `MARKETING_ENQUIRIES_MAILBOX`: the inbox address, e.g. enquiries@production-solutions.group. Until this is set, nothing is read.
- `MARKETING_ENQUIRIES_BRAND` (optional): the Hub brand id these leads belong to. If it isn't set, the first active brand is used.

**What happens.**
- Every 15 minutes, alongside the invoice import, each unread email becomes one lead.
- Once read, the email is marked as read.
- Emails sent from the inbox itself are skipped.

The app's Microsoft 365 access must cover this mailbox, the same way it covers the invoice mailboxes.

## 3. Typed in

Use **Add a lead** on the page for phone calls, trade shows and the like.

## What happens next

- **Alerts.** New leads from the form or the inbox notify the brand's named approvers, or the admins if the brand has none. Set this under My notifications ("A new marketing lead comes in…").
- **Add to BD.** Staff who can add BD deals can press this. It makes a deal at Lead stage, owned by them, with a source such as "Marketing · Website form · LinkedIn".
- **Not a lead.** This sets it aside. **Reopen** brings it back.
