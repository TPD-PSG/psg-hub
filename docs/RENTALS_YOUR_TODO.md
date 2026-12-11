# Rentals website and Friday offers: things only Toby (or the rentals team) can do

Build plan: docs/RENTALS_WEBSITE_PLAN.md.

## Before the Rentals pages go live
- [ ] Tick the kit to show on the website (Kit › tick items › Show on website), with a short spec, what's in the box and a photo for each.
- [ ] In the Hub's Railway service (Variables), add each of these on its own:
  - `RENTALS_REVALIDATE_URLS`: `https://production-solutions.group/api/rentals/revalidate`
  - `RENTALS_REVALIDATE_SECRET`: a long random value. Keep it in 1Password ("Live systems: keys").
- [ ] In the PSG website's Railway service, add `RENTALS_REVALIDATE_SECRET` with the same value. Without it, the pages still update within 10 minutes.
- [ ] Check that rentals@production-solutions.group exists and is watched: the website gives it out if the Hub can't be reached.
