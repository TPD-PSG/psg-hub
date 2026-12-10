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
- [ ] Say "push it" for the two websites (psg-website and tws-website). Their careers links now go to /careers on both sites instead of Sage HR (old TWS /jobs links redirect). Done 10 Dec.
- [ ] Tell me the TWS freelancer join form address. Until then, the TWS yellow band links to the Hub's /join-freelancers form.
- [ ] Once live: publish a test job, check it shows on both websites, apply with a CV, and check the application lands on the job in the Hub. Then close the test job.

## After stages 3 and 4 (board, applicant record, interviews)
- [ ] On each live job's board, use **Hiring team and stage actions** to add the hiring team and choose what each stage does (email, tell the team, scorecard). Add the practical task brief for jobs that have one.

## After stage 5 (offers and onboarding)
- [ ] Recruitment › Templates and approvers › Offer letters and contracts: replace every [square bracket] in the starter templates for Production Solutions Group and The Workshop Stoke with your own wording (holiday, notice, pension, sick pay, who signs). An offer can't be saved while any are left.
- [ ] In the same place, add each company's policies for new starters to read and sign (health and safety, IT and phones, conduct…).
- [ ] Check Finance have the Finance area in their Hub permissions: they get the "new starter for payroll" alert and the page with bank and NI details to add to Sage.
- [ ] Probation is typed in on every offer (no default), as you asked.

## After stage 6 (job boards, talent pool, reports, the move from Sage)
- [ ] **Indeed (free listings):** in Indeed's employer account, set up an XML job feed with the address on Recruitment › Job boards (`…/api/careers/indeed.xml`). Indeed checks it every few hours. Only published, open jobs are in it.
- [ ] **LinkedIn (free listings):** on Recruitment › Job boards, type each company's LinkedIn page id (the number in the page's admin address). Then ask LinkedIn (Talent Solutions "job wrapping" / XML feed request) to read the feed address on the same page.
- [ ] Say "push it" for the two websites too: they now pass ?via=indeed or ?via=linkedin on to the apply form, so you can see on Reports which board each applicant came from.
- [ ] **Sage HR API key:** in Sage HR (Settings › Integrations › API), switch the API on and copy the key. In Railway (Hub web service › Variables), add these one at a time:
  - `SAGE_HR_SUBDOMAIN`: the first part of your Sage HR address (the bit before `.sage.hr`)
  - `SAGE_HR_API_KEY`: the key. Keep it in 1Password ("Live systems: keys").
- [ ] Recruitment › Job boards › Move from Sage: press **Read Sage**, check the numbers (Sage had 14 jobs and 156 applicants on 10 Dec), set each job's company (workshop jobs to The Workshop Stoke), then **Move now**. It only moves open jobs and the talent pool, and can only be done once. If any file couldn't be copied, it says how many: get those from Sage by hand.
- [ ] After the move: open each moved job (they arrive as drafts), check the advert, and publish it.
- [ ] Run Sage and the Hub side by side for a week; post new jobs from the Hub only.
- [ ] **Switch off Sage Recruitment** on [date to choose], after a last check that nothing new came in. Update any posted links to talent.sage.hr job pages.
- [ ] Remove `SAGE_HR_API_KEY` from Railway once Sage is switched off.
- [ ] Keeping rules are on: 6 months after a job closes for "this job only", 12 months after they agreed for the talent pool. The Hub deletes on these every hour. Hired people are kept. Change them on Recruitment › Job boards.
