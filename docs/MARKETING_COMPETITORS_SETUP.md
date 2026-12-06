# Marketing › Competitor watch: setup

Stage 3d-1 (6 Dec 2026). This lives on **Marketing › Competitors, PR & bids**.

## Using it

1. Click **+ Add a competitor**: their name, their website, and up to 5 of their pages to watch (their news, projects or hire stock pages work best). Optionally, words for the news search; it defaults to their name in quotes. Add words like `theatre` if their name is common.
2. Every Monday (catching up to Wednesday), the live server:
   - reads each watched page and notes the lines that are new since last week (the first week only records the page);
   - reads Google News for the last 7 days;
   - asks Claude for a short summary written **only** from those changes and headlines (a few pence a week; there's no call at all in a quiet week).
3. The marketing report recipients (Brands, budgets & approvers › Reports) get a notification when it's ready. Admins can press **Check now** at any time.

Each summary has "What the summary was written from" underneath, so every point can be checked.

## Settings

- Nothing is needed to switch it on: Claude (`ANTHROPIC_API_KEY`) is already set on the live server.
- `MARKETING_COMPETITORS=off` in Railway stops the Monday check.

The Hub reads only public https pages, never addresses inside a private network, and it logs in nowhere.
