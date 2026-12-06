# Marketing › Review requests: setup

Stage 3c (6 Dec 2026). This lives on **Marketing › Email, Google & reviews**, below the Google reviews.

## What it does

Every morning the live server looks for work finished in the last fortnight:

- jobs marked **complete**;
- hires marked **returned**;
- productions marked **closed** that have a client.

For each one it drafts a short thank-you that asks the client contact for a Google review. The brand is the one whose company did the work. The brand's approvers get a notification, "Review requests are ready to check". Nothing is sent until an approver presses **Send**. Admins can press **Look now** instead of waiting for the morning.

**Who is asked**, in this order:
1. The record's client contact (for a job, its "client" contact).
2. Otherwise, the client company's people, passing over accounts and finance contacts.
3. Otherwise, the email typed on a hire.

**The rules are built in:**
- Real clients only.
- Never with an offer, and never asking for a number of stars (Google's rules). The Hub refuses words like that.
- Nobody is asked twice in 90 days.
- Nobody who has unsubscribed from our emails is asked.
- Requests go from `MARKETING_NEWSLETTER_FROM`, as newsletters do.

## One thing to set up (an admin, in the Hub)

Each brand needs its Google review link:

1. In the brand's Google Business Profile (on Google search or Maps, signed in as a manager), go to **Ask for reviews** and copy the link. It starts `https://g.page/r/…`.
2. On the tab, click **Add the link** on the brand's card and paste it.

Once a brand's Google location is chosen (stage 3b), its link is used automatically if none is typed. Rentals & Crew uses PSG's link.
