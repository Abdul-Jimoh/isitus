# Is It Us?

**When an incident opens in Jira, this app checks whether a vendor you depend on is the likely cause, and shows the proof.**

**Demo video (1 min 43 s):** https://youtu.be/8sxDmHKXZH0

![A Jira incident with the app's answer, Likely upstream, in an internal note and in a side panel with a timeline and a link to the vendor's record](docs/images/incident.png)

## Try it

You need to be an admin of a Jira Cloud site.

<details>
<summary><b>No Jira site, or want a separate one for testing? Create a free one</b></summary>

1. Open [Atlassian's sign-up page for Jira Service Management](https://www.atlassian.com/try/cloud/signup?bundle=jira-service-management) and sign in or create an account.
2. If you already have a site, choose the small **create a new workspace** link at the bottom, not **Go to workspace**.
3. Give it any name, such as `isitus-test`. If you are asked about your team or a template, choose **IT service management**. This gives you the Incident work type that the live test below needs.

</details>

1. Open the [installation link](https://developer.atlassian.com/console/install/32ed8720-768f-49cd-82c7-2d5833cac61c?signature=AYABeBWSvoSP4vNa4%2FRNlPSsFRgAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBQfXg1d%2FeK1ZR2hNBHn2qIAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDF1IZhIqLPO1UW6C5QIBEIA77rN7tUJrJ9vOQ7K%2Fq97qeUCerMoaSTtDa7bStINErQDmrzt3E%2FVxcjvmV%2FhFbxyaEz%2FrHI9wFXnMjCgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgENcxGqnt%2FeYJ2XgxYe3NHuAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMBgblo5hZvVkNLZ1eAgEQgDtqYAppa2LlQoRGh1Qs2vQ9BbHcpW2hlchHOtef4lOUpIsQacv4yrOxL29Xe8JigyrgR%2BEb4cUWxutmdwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAWi7n6KbaZZN9l8gzSw9U4YAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAz9gx65aSgNnj%2FAXDACARCAOwkMhgJ%2BNxBOeuhruQgoepjy97sx1y1h%2Ff2BdFBLIaIGVF%2FAVJk5dKc51CcLJ7VfJDTmOZld8waC8JEPAgAAAAAMAAAQAAAAAAAAAAAAAAAAAMP5nR1Qi%2FL2Atp3iHm5t5L%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIAfy5DciIzycUDAiK9ObqgrTTEN8tg7HHR11L%2BVyh0r9ealnJybuIElqXtJpAJ7qW9mgjFDaE4oA%2FPRNk5ytMxVJ4%3D&product=jira), choose **Get app**, pick your site and approve the permissions.
2. In Jira, open **Settings (cog) > Marketplace apps > Is It Us?**.
3. Choose **Try a past outage**. It opens on a real GitHub outage and shows what your team would have been told.
4. Change when your incident opened, or which part you depend on, and watch the answer change.

That takes about a minute. It runs the same check as a live incident, and posts nothing to Jira. It uses a sample service, so you don't have to set one up.

![The Try a past outage page, showing a real GitHub outage and the answer Likely upstream](docs/images/replay.png)

<details>
<summary><b>Try it on a live incident (about 3 minutes, needs a Jira Service Management project)</b></summary>

1. On **Services**, choose **Add service**. Name it `Notifications`, with the owning team `Messaging team`.
2. On **Vendors**, choose **Add vendor** and pick one. Link one or more of its components to `Notifications`.
3. Create a work item of type **Incident**. Leave **Affected services** empty.
4. The app comments within about a minute. Open the **Is It Us?** panel on the right of the incident for the timeline and evidence.

If no vendor has trouble at that moment, "No vendor issue" is the correct answer. A vendor whose only problem is a minor one that has been open for more than 3 hours gives "Partial". For "Likely upstream", pick a vendor the Vendors page shows with a recent or major incident.

</details>

## The problem

On 18 November 2025, Cloudflare went down and websites across the internet started returning errors. Even Cloudflare's own engineers [first suspected an attack](https://blog.cloudflare.com/18-november-2025-outage/).

Now imagine being on call that day at a company that only *uses* Cloudflare. You read your logs. You roll back your last release. Nothing helps, because nothing you own is broken.

Every incident starts with the same question: is it us? The answer is often already public on a vendor's status page. But in the middle of an incident, nobody has time to check every vendor, work out which of their services depend on the broken part, and compare the times.

## What it does

You choose your vendors from a list of 45, and link their parts (such as Twilio's SMS) to your own services. When an incident opens, the app gives one of three answers:

| Answer | Meaning |
|---|---|
| **Likely upstream** | A vendor reported trouble, around that time, on a part your service depends on. |
| **Partial** | A vendor you use has trouble, but not on a part linked to the affected service; or only a minor or unrated problem that was already open for more than 3 hours before your alert (any problem open for more than 3 days), so it may be unrelated; or the incident names services that aren't set up in the app. |
| **No vendor issue** | None of your linked vendors reported a problem. Look inward first. |

If no vendor could be compared, because none are linked yet or a status page couldn't be read, it says **Not checked** instead.

The answer is posted as an internal note, so customers don't see it. Vendors often post late, so the app checks again for an hour and comments if the answer changes.

The same answer is available in other places:

- **Rovo agent:** explains the evidence and drafts a customer update.
- **Atlassian search:** vendor outages are added to Teamwork Graph, so your team can find them.
- **Coding agents, over MCP:** an agent can ask "is it us?" before it changes code that was never broken.
- **History page:** how many incidents each vendor was the likely cause of, and how long they stayed open, with a CSV download.

| Vendors | Rovo agent |
|---|---|
| ![The Vendors page with 90 days of outages for each vendor](docs/images/vendors.png) | ![The Rovo agent explaining an incident and drafting a customer update](docs/images/rovo.png) |

## How it works

**No AI model decides the answer.** Fixed rules do. A vendor outage counts if it:

- was open when your incident opened, or ended up to 15 minutes before, or started up to 45 minutes after; and
- hit a part you linked to the affected service.

Some vendors keep small, local problems open for a day or more: 36 of Twilio's last 45 incidents were minor and stayed open for over 3 hours, mostly delays at single carriers. Minor or unrated problems open for more than 3 hours, and any problem open for more than 3 days, can make the answer Partial, never Likely upstream.

The same inputs always give the same answer, and every claim links to the vendor's own record. Rovo only puts the result into words.

```mermaid
flowchart LR
  V[Vendor status pages] -->|every 5 minutes| P[Poller]
  P --> S[(Forge storage)]
  P --> G[Teamwork Graph]
  J[New Jira incident] --> R{Fixed rules}
  V -->|read live| R
  S --> R
  R --> C[Comment and panel]
  R --> A[Rovo agent and MCP tools]
```

It runs entirely on Atlassian Forge, in TypeScript, with React for the pages.

## Results

I replayed 325 real outages from seven vendors' public histories (GitHub, OpenAI, Twilio, Cloudflare, Vercel, Sentry and Jira). For each outage I simulated an alert at nine moments, from a day before it to three days after it started: 2,896 checks. "Caught" means the app said Likely upstream when an outage on the linked part was open at that moment, counting from 10 minutes before the vendor posted it. The team is assumed to depend on the first part each outage lists.

| When the alert fires | Caught | Missed | Wrongly blamed | Correctly cleared |
|---|---|---|---|---|
| 40 minutes before the outage started | 23 | 0 | 297 | 5 |
| 20 minutes before it started | 23 | 0 | 295 | 7 |
| 10 minutes before the vendor posted | 318 | 0 | 0 | 7 |
| 5 minutes after it started | 303 | 0 | 15 | 7 |
| 30 minutes after it started | 267 | 0 | 24 | 34 |
| 2 hours after it was resolved | 9 | 9 | 2 | 299 |
| 6 hours before it started | 13 | 11 | 2 | 299 |
| 1 day before it started | 12 | 11 | 2 | 300 |
| 3 days after it started | 5 | 8 | 3 | 286 |

What this shows:

- **Around an outage's start**, from 10 minutes before the vendor posted to 30 minutes after it started, every alert was caught: 888 of 888.
- **Far from any outage**, 9 of 1,193 alerts were wrongly blamed on a vendor.
- **The 39 misses** are alerts that landed inside a different, older outage that had been open a long time: 35 inside minor or unrated outages open for over 3 hours, and 4 inside a major Jira outage open for over 5 days. The app says Partial there on purpose, because such outages are rarely the cause of a new alert. The replay counts them as misses anyway.
- **20 to 40 minutes before a vendor's outage starts**, the app blames the vendor most of the time. That is a choice: most vendors record the start within seconds of their first post (all of GitHub's last 50 incidents, 49 of Jira's), so customers often notice first. The app accepts outages that start up to 45 minutes after your alert, and pays for it here.

The alert times are simulated, so this measures the rules, not a year of real use. On a live test during Vercel's real CDN outage on 20 December 2026, the internal note appeared 7 seconds after the incident was created.

### What it can't do

- It only knows what vendors publish. If a vendor never posts, the app can't see the outage.
- "Likely upstream" means the time and the part match. It doesn't prove the cause.
- It supports vendors with a Statuspage-style feed. Slack, Stripe, AWS and others with their own formats aren't covered yet.
- Some vendors, such as OpenAI, don't say which part broke. Those outages count for every service linked to that vendor.

## Run it yourself

You need Node 24, and for a deploy, the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/) and an Atlassian site.

```bash
npm ci
npm test                 # all tests, no account or network needed
npm run check:vendors    # checks all 45 vendor feeds live
```

To deploy your own copy:

```bash
npx forge register
npm run deploy
npx forge install
```

[AGENTS.md](AGENTS.md) maps each claim above to the code and the test behind it.

## Privacy

The app stores no names, email addresses or account IDs of people. It stores the service and team names you enter, and sends no Jira data to vendors. See the [privacy policy](https://gist.github.com/Abdul-Jimoh/991f65e13b85fc1a52840a93fa113c12).

Built for Codegeist 2026.

## Licence

[MIT](LICENSE)
