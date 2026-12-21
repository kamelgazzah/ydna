---
id: admin-inscriptions
title: Administration — sign-up requests and accounts
audience: admin
page: admin
order: 30
keywords: request | sign up | sign-up | register | validate | approve | accept | reject | refuse | link | guest | member | account | user | role | reader | contributor | snp trees | access | disable | password | link | invitation
questions: How do I validate a sign-up request? | How do I give access to a SNP tree? | How do I link a guest to their card?
---

## Review a request
Administration → **Sign-up requests** (the number waiting is shown on the tab and in the bell). Open a request: the person's form, lineage, and **suggestions** of persons of the tree (same first name, score = generations that match), plus a free search.

## Decide
- **Approve and link**: the account is linked to the chosen person and sees their family's tree.
- **Approve as guest**: sign-in allowed, no family tree until linked (later: open the request → **Link**).
- **Reject**: optional reason shown to the person; the account is deleted 30 days later.

A request never creates a person in the tree: if the person is not there yet, create them from their father's card, then link them.

## Y-SNP trees at validation
Below the request, the **Y-SNP trees** block lists each tree with **No access** (default), **Reader** or **Contributor**. The choice is saved with the approval, for a guest as for a linked member. For a request already approved, the **Save** button applies a change.

## Accounts
Administration → **Users**: create an account (the invitation link goes by e-mail, or stays to copy when sending is not set up), disable, enable, delete, see the status.

**Sending e-mails** (Administration → **E-mail**): invitations, forgotten passwords, sign-up decisions and question alerts go through the **Google relay (Apps Script)** (the simplest: a small script in your Google account sends with your Gmail, about 90 e-mails a day), **Brevo** (free, 300 e-mails a day, allowed by Render), **Gmail** (advanced) or **SMTP** (for another host: Render's free plan blocks SMTP ports). Setting up the Google relay (the **📘 Step-by-step guide** on the screen details every click and common problems): **1. Generate the secret**, **Copy the script**, paste it into a new Apps Script project, run “autoriser”, deploy as a **Web app** (execute as: me; access: anyone), paste the /exec address, then **Check the relay** and **Send the test**; after a new secret, paste the script again and deploy a new version. Setting up Brevo: create the account, confirm the sender address, create an API key, allow Render's IPs, paste the key, then **Check the key and the sender** and **Send the test**. A **fallback** takes over when the primary transport fails; **Last sends** shows what was sent or not (no content, no address). As long as no sending is set up, a banner says so at the top of Administration.

## Rescue mode: database unavailable
If the database does not answer (host quota, pause, outage), SmartDNA stays online in **rescue mode**: a red banner says so and the data cannot be read. The server tries again every minute and resumes by itself as soon as the database answers.

The administrator can open the **Rescue sign-in** (link in the banner, or the `/rescue` address) with the rescue e-mail and password set in Render. It only works during the outage. The page shows the host, since when the database is missing, the last error, the number of tries and the next one; **Try again now** tries at once. To set this password: `npm run rescue:hash` on your computer, then copy the resulting hash into Render.
