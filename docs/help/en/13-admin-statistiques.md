---
id: admin-statistiques
title: Visit statistics
audience: admin
page: admin
order: 33
keywords: statistics | visits | dashboard | audience | country | ip address | ip | ipinfo | detect | locate | flag | referrer | most viewed pages | purge | visit log | my addresses | my ip address | exclude | do not count | my visits | this device | notrack
questions: How do I assign a country to an IP address? | How do I detect the visitors' country automatically? | How do I read the visit statistics? | How do I stop counting my own visits?
---

## Read the statistics
Badge menu → **Visit statistics** (admin only). At the top, choose **All**, **Public site** or **ydna space**, and for the ydna space **Members** or **Without an account**. The key figures (total, last 7 days, last 24 hours, distinct IP addresses, active members) are followed by visits per day and the most viewed pages over 30 days, the countries, then the **Latest visits**. Admin accounts are not counted. Visits are kept 365 days; **Purge the visit log** deletes them earlier.

## Country of IP addresses
In **Latest visits**, the **Country** column assigns a country to an IP address; it applies to all its visits, past and future. In the list, type the first letters of the country (“t” then “tu” for Tunisia) to jump to it. **Detect** asks the site ipinfo.io for the country of this IP; **Detect IPs without a country** does it for every IP that has none yet (50 at most per click, most recent first). A country already chosen is never replaced: to correct it, choose another one in the list, or “— Country —” to clear it. 🔍 opens the IP's page on ipinfo.io. IP addresses are sent to ipinfo.io only on your click (the site's Privacy page says so); private addresses (local network) cannot be located.

## Exclude my IP address and this device
Your own visits skew the statistics. The **My addresses and this device** card shows **your public IP address**; **Stop recording visits from this IP** adds it to the excluded addresses (with an optional label, “Home”, “Work”…) and, if you tick the box, deletes the visits already recorded from it. From then on, nothing coming from that address is recorded: public site, SmartDNA with or without an account, shared links. Your address may change (provider, phone on 4G): the card says so, then exclude the new one; **Remove** records an address again, **Exclude another address** adds one by hand. For a phone, prefer **Do not count this device**: the choice is kept by the browser, even when the address changes; a page of the public site opens to record it there too. To be done on each device and each browser.
