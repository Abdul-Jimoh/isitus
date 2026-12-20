---
name: is-it-us
description: Before debugging errors, timeouts or failed deliveries in a service that depends on third-party vendors, check whether a vendor outage explains them, using the Is It Us? MCP tools on the team's Atlassian site.
---

# Is It Us? — check vendor outages before you debug

Is It Us? is a Forge app installed on the team's Atlassian site. It watches the public status
pages of the vendors the team depends on (for example Twilio, GitHub, Cloudflare, OpenAI). The
team's admin has linked vendor components (such as "Twilio SMS") to the team's own services (such
as "Login"). The tools answer from that map and the vendors' own records. The answer is decided by
fixed rules, not by a model.

## When to use it

Call `is_it_us` first when any of these is true:
- a service starts failing, timing out or dropping messages and nothing obvious changed in the code;
- an error comes from a vendor SDK or API (HTTP 5xx from a vendor, webhook delays, SMS not delivered);
- someone asks "is it us or them?", or proposes a rollback during an incident.

Do not use it for bugs that are plainly in local code (type errors, failing unit tests).

## Tools

### `is_it_us(service?, since?)`
- `service`: the team's service name as set up in Is It Us?, for example `Login`. Leave it empty to
  check every mapped service. An unknown name returns the list of known services, so call again
  with one of them.
- `since`: when the trouble started. Use an ISO 8601 time (`2026-12-17T09:30:00Z`) or a relative
  time (`20m`, `2h`, `1d`). Leave it empty for now. At most 90 days back.

It returns one of three verdicts, then each matching vendor incident with its status page link:

| Verdict | Meaning | What to do |
|---|---|---|
| **Likely upstream** | A vendor reported an incident on a component this service depends on, around that time. | Hold risky changes such as rollbacks and restarts until you have read the vendor's record. Tell the user it is likely the vendor, with the link. This is strong evidence, not proof. |
| **Partial** | A vendor the team uses has trouble, but not on components mapped to this service, or only in a minor, maintenance or unrated incident open for more than 3 hours (any incident open more than 3 days) before the alert. | Check whether the service really uses the components named, or whether the old incident matches the symptoms. Keep debugging locally. |
| **No vendor issue** | No linked vendor reports a problem around that time. | Debug the team's own code and infrastructure. |

It says **Not checked** instead when no vendor could be compared: none are linked to a service, or
their status could not be read. Do not treat that as the vendors being fine.

A vendor incident counts if it was open at that time, ended no more than 15 minutes before, or
started up to 45 minutes after, because vendors often post late.

### `vendor_status(vendor?)`
The current status of each watched vendor, with open incidents and links. Pass a name such as
`Twilio` for one vendor.

### `vendor_incident_history(vendor, range?)`
A vendor's incidents over the last `range` days (`7d`, `30d`; default 30, at most 90), newest
first, with impact, how long each was open and the total minutes. Use it for vendor reviews, SLA
credit claims, or to see if a vendor has a pattern.

## How to answer

- Lead with the verdict in one sentence, then the vendor incidents with their links.
- Quote only what the tools return. Never invent a vendor incident, a time or a link.
- If the tools say no vendors are watched or no services are set up, tell the user that a Jira
  admin can set this up on the Is It Us? settings page.

## Example

> User: SMS login codes stopped arriving about 20 minutes ago. Fix it.
>
> Call `is_it_us(service: "Login", since: "20m")`.
>
> If the answer is Likely upstream with "Twilio reported 'SMS delivery delays to US carriers' (major
> impact, investigating) 6 minutes before…", reply: "This looks like a Twilio outage, not our code:
> Twilio reported SMS delivery delays 6 minutes before the codes stopped
> (link). I'd hold any rollback and watch their status page." Only then offer to look at the code.

## Connecting

The tools are served by Atlassian's MCP endpoint for this app:

```
https://mcp.atlassian.com/forge/32ed8720-768f-49cd-82c7-2d5833cac61c
```

For example, with Claude Code:

```
claude mcp add --transport http is-it-us https://mcp.atlassian.com/forge/32ed8720-768f-49cd-82c7-2d5833cac61c
```

Then run `/mcp` to sign in to Atlassian and pick the site. External MCP access is off by default:
a site admin turns it on in Atlassian Administration under Apps > Sites > (site) > Connected apps >
Is It Us?. The tools read only vendor status and the team's service map; they do not read or
change Jira work items.
