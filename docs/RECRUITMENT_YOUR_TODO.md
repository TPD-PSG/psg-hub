# Recruitment: Toby's to-do

Things the Hub can't do for you. Tick them off as you go.

## After stage 1 (jobs and approval)
- [ ] Recruitment › Templates and approvers (as an admin): name the approvers for Production Solutions Group and for The Workshop Stoke. Until you name anyone, only admins can approve.
- [ ] Add advert templates for each company (or one shared one) so new jobs start from your wording.

## After stage 2 (apply form and careers pages)
- [ ] Check the recruitment@production-solutions.group mailbox exists, and that the Hub's mail app is allowed to send as it. Thank-you emails come from that address.
- [ ] In Railway (Hub web service › Variables), add these one at a time:
  - `CAREERS_REVALIDATE_URLS`: `https://production-solutions.group/api/careers/revalidate,https://www.workshop-stoke.co.uk/api/careers/revalidate`
  - `CAREERS_REVALIDATE_SECRET`: a long random value. Keep it in 1Password ("Live systems: keys").
- [ ] In each website's Railway service, add `CAREERS_REVALIDATE_SECRET` with the same value. Without it, the pages still update within 10 minutes.
- [ ] Say "push it" for the two websites (psg-website and tws-website). Their careers links now go to /careers and /jobs instead of Sage HR.
- [ ] Tell me the TWS freelancer join form address. Until then, the TWS yellow band links to the Hub's /join-freelancers form.
- [ ] Once live: publish a test job, check it shows on both websites, apply with a CV, and check the application lands on the job in the Hub. Then close the test job.
