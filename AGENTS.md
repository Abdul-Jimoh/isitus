# AGENTS.md

A map of this repository for coding agents and reviewers.

**What it is:** a Forge app for Jira. It compares the time of a Jira incident with outages on vendors' public status pages and returns one of three verdicts: `likely-upstream`, `partial`, `no-vendor-issue`.

## Commands

| Command | What it does | Expected result |
|---|---|---|
| `npm ci` | Installs dependencies (Node 24, see `.nvmrc`) | |
| `npm test` | Runs all tests. No network or account needed | 27 files, 148 tests pass |
| `npm run typecheck` | Type check | No output |
| `npm run build:ui` | Builds the Custom UI into `ui/dist` | Build succeeds |
| `npm run check:vendors` | Compares all 45 vendor feeds with the vendors' public pages. Needs network | `45 vendors checked, 0 failed` (20 December 2026) |
| `npx forge lint` | Validates `manifest.yml`. Needs a Forge login and a built `ui/dist` | No issues found |
| `npm run deploy` | Builds the UI and deploys to the Forge development environment. Needs a Forge login | |

## Where things are

| Path | Contents |
|---|---|
| `manifest.yml` | Every module, permission and allowed outside address |
| `src/domain/` | Pure logic with no Forge imports: matching, timeline, history, text, replay |
| `src/domain/match.ts` | The verdict rules (`matchAlert`) and the time window (`WINDOW`) |
| `src/statuspage/client.ts` | Fetches vendor feeds |
| `src/catalogue/vendors.ts` | The 45 vendors |
| `src/sync/` | The five-minute poll and the Teamwork Graph writes |
| `src/incident/` | Checks an incident, decides whether to comment, and rechecks for an hour |
| `src/handlers/` | Entry points: Jira trigger, poll, Rovo actions, MCP tools |
| `src/resolvers/` | Back end for the settings pages and the incident panel |
| `src/storage/repo.ts` | Every Forge storage key and what it holds |
| `ui/src/` | React pages: `admin/` (settings) and `panel/` (incident) |
| `prompts/agent.txt` | The Rovo agent's instructions |
| `skills/is-it-us/skill.md` | How a coding agent should use the MCP tools |
| `test/fixtures/` | Real vendor responses; sources and dates in `SOURCES.txt` |
| `replay/results.json` | Results of the accuracy replay |

## Claims and where to check them

| Claim | Code | Proof |
|---|---|---|
| Verdicts come from fixed rules, not a model | `src/domain/match.ts` | `test/domain/match.test.ts`: "is deterministic, cites a link for every finding…" |
| Window: 15 minutes before to 45 minutes after | `WINDOW` in `src/domain/match.ts` | `test/domain/match.test.ts`: "keeps the window constants the summary promises" |
| Unlinked vendors are never blamed | `src/domain/match.ts` | `test/domain/match.test.ts`: "ignores vendors with nothing mapped: watched is not depended on" |
| A minor or unrated incident open more than 3 hours before the alert (any incident more than 3 days) gives Partial, not Likely upstream | `LONG_RUNNING` and `isLongRunning` in `src/domain/match.ts` | `test/domain/match.test.ts`: "says partial, and why, when a minor incident on the service was open for hours before the alert" and "draws the long-running line at 3 hours…" |
| Replay of 325 outages: 888 of 888 alerts around an outage's start caught, 9 of 1,193 far from any outage wrongly blamed, 39 misses inside older long-running outages (per-time table in the README) | `src/replay/replay.ts` | `test/replay/replay.test.ts` recomputes it from the fixtures and compares it with `replay/results.json` |
| Rechecks for an hour after the alert | `src/incident/freshness.ts` | `test/incident/freshness.test.ts` |
| Comments again only when the answer changes | `src/incident/posting.ts` | `test/incident/posting.test.ts` |
| Comments are internal notes, hidden from customers | `src/jira/comment.ts` | `test/jira/comment.test.ts` |
| One first comment, even if two checks overlap | `src/storage/claim.ts` | `test/storage/claim.test.ts`, `test/incident/run.test.ts` |
| Falls back to stored data when a status page is down, and says so | `src/incident/assess.ts` | `test/incident/assess.test.ts` |
| Says "Not checked", not "No vendor issue", when no vendor could be compared | `src/domain/summary.ts` | `test/incident/assess.test.ts` |
| Sends Teamwork Graph only what changed | `src/sync/poll.ts` | `test/sync/poll.test.ts` |
| Days without data show as "no record", not as fine | `src/domain/strip.ts` | `test/domain/strip.test.ts` |
| Settings can be read and changed only by Jira admins | `src/resolvers/guard.ts` | `test/resolvers/guard.test.ts` |
| The app may call only the vendors' status hosts | `manifest.yml` (`external.fetch`) | `test/manifest-egress.test.ts`, `test/domain/source.test.ts` |
| "Try a past outage" uses the same rules as live incidents | `src/domain/replay.ts` calls `matchAlert` | `test/domain/replay.test.ts` |

Not covered by automated tests: the React pages, the Rovo agent's wording, and the time from incident to comment (about 6 to 8 seconds in four live tests on 20 December 2026; the last two confirmed through the Jira API that the comment is internal, and one of them that it is absent from the customer portal).

## Known limits

- The accuracy replay uses real outages but simulated alert times. The team is assumed to depend on the first part each outage lists.
- Vendors publish only their latest 25 to 50 incidents. Older history builds up from the day a vendor is added.
- Only Statuspage-style feeds are supported.
- An outage with no listed components counts as affecting every service linked to that vendor.
- Teamwork Graph needs an organization admin to connect the app once. Everything else works without it.
- `rovo.open` sometimes opens the agent without the prompt. The panel shows the text to paste when that happens.
- `npm audit --omit=dev` reports 5 high advisories, all through `@forge/bridge`. Plain `npm audit` also lists development tools such as `@forge/cli`.
- In the replay, an alert counts as inside an outage from 10 minutes before the vendor posted it until the vendor resolved it. Outages a vendor never posted can't be measured.
- Alerts 20 to 40 minutes before a vendor's outage starts are blamed on the vendor most of the time (592 of 650 in the replay), because the window accepts outages that start up to 45 minutes after the alert.
- The History page counts a "Not checked" incident as "No vendor issue".
- A manual "Check again" at the same moment as the five-minute recheck could post the same change twice.
