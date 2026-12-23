# Audit: what depends on a crew today

Checked on `main` at c447729 and on PR #60. The app was exported for the web and run against the real server with synthetic people, on a Saturday at 22:15 (Paris), 390 x 844. Native-only behaviour (notifications, NFC, background location) was not exercised.

Evidence: `00-baseline/*.png` (real captures) and `00-baseline/probe-main.txt` (real server, `tsx probe.mts <repo root>`; P1 to P8 give the same lines on PR #60 at 6f370bc; the two commits added since touch only the clock theme and the update workflow. P9 was run on `main` only).

## The cause

A party, a bar, a pot, an SOS, a cheer, a game result, a poll and a chat all hang off a crew: 20 tables reference `crews`, 17 of them `not null`. The interface repeats the database. So a crew is the entry ticket, and whatever happens without one has nowhere to be shown.

## Findings

| ID | Where | Observed | Effect | Severity |
|---|---|---|---|---|
| F1 | SOS | Signed in without a crew: the server answers 201 with no alert, and the app on `main` says "Alerte envoyée au crew" (P5, seen on screen: `sos-nobody-told.png`). A party guest from outside the crew gets a 404 (P6). Alone in a crew: one alert, nobody told (P5b). PR #60 fixes only the first case. | Someone in trouble believes help is coming. | P0 |
| F2 | Drinks | In a crew, four drinks and no party: crew mates see nothing, 0 on the board, 0 nights, empty feed (P2). | This is "what I do outside does not show". | P1 |
| F3 | Drinks | Invited, answers late: the figure appears but drinks stay at 0 (P3). Same when the party is created after the first drinks (P4), and when a drink logged offline arrives after the party closed (P9). A drink is tied to a party once, when the server receives it, and never again. | The live screen contradicts itself. Lazy and offline people lose their night. | P1 |
| F4 | New party | Without a crew the screen is one sentence and no button. | Dead end. | P1 |
| F5 | Soirée tab | Same screen with no crew, with three crew mates drinking, and with an invitation to a party going on. Only a badge on another tab changes. No way to start or join a party from here. | The tab people live in never mentions people. | P1 |
| F6 | Crew tab | "Personne n'a encore donné son statut" while two of its members are in a live party. Status and presence do not know each other. | The app looks wrong. | P1 |
| F7 | Friends | Two accepted friends, no shared crew: neither sees that the other is out (P8), though the arrival flow offers "friends" as an audience for exactly that. | A setting that does nothing. Friends are decorative. | P1 |
| F8 | Bars tab | The map is replaced by "join or create a crew". | A map that needs a group. | P1 |
| F9 | Several crews | One crew is shown at a time, the first by default, even when the party is in the other. Two crews out together need two parties and each drink lands in one (P7). Many screens quietly use the first crew. | People must know which box they are in. | P2 |
| F10 | Crew tab length | About 1,800 px for one crew: 4 status tiles, 7 days, a call form, a calendar, a party, chats, a card. Four full-width amber buttons compete. The new party button sits below the fold. | No obvious thing to do. | P2 |
| F11 | Arrival flow | 15 screens with a new account, 5 of them about visibility and 1 about the crew, before the first drink. 8 for a guest. | Lazy people leave, or tap through privacy without reading. | P1 |
| F12 | New party form | 14 moods, name, format, 7 days, start, end, for a night that already started. | Nobody fills this in at a bar, so no party exists, so F2 happens. | P2 |

F11 to F2 is one chain: too much setup, so no party, so nothing shows.

## Open pull requests

None of them touches the crew model.

| PR | What | Effect on this work |
|---|---|---|
| #60 draft | Game fairness, safe writes, offline, bars map | The base to build on: it rewrites `bars.tsx`, `crewData.ts`, `radar.ts`, `mutations.ts`, `sos.tsx`. Merge first. |
| #52 draft | Post-quantum chat encryption | Chat groups must also work for a party without a crew. Check together. |
| #41, #42 | 44k drinks, typo search, trends by bar | #42 is stacked on #41 and adds one more crew-only screen. It also takes migration number 052, as #60 does. |
| #46, #44, #43 | Quiet hours layout, CI | Independent, behind `main`. |
| #57, #59 | Dependency bumps | Independent of this, but they touch the same lockfile. |

Checks on 22 December 2026, late evening: #60, #57, #52 and #42 can merge and are green. #41, #44 and #46 are green and only behind `main`. #43 is red (its iOS build job fails). #59 is red: the dependency bump breaks the typecheck on two text inputs.

## Branches

33 branches. Nothing was deleted.

- **19 can go**, merged and with nothing added since: `claude/cool-tesla-sn3e4w`, `claude/eloquent-tesla-51a30j`, `claude/gifted-darwin-601eyn`, `codex/expand-drink-catalogue`, `codex/expo-updates`, `codex/more-bar-drinks`, `codex/simplify-ui-copy`, `dependabot/npm_and_yarn/other-minors-803f901d70`, `dependabot/npm_and_yarn/react-native-async-storage/async-storage-3.1.1`, `dependabot/npm_and_yarn/typescript-7.0.2`, `dependabot/npm_and_yarn/vitest-5.1.0`, `fix/audit-core-ux-20261120`, `fix/diagnostic-journal`, `fix/live-activity-lifecycle-20261118`, `fix/ota-update-screens-ux`, `fix/profile-loading`, `ota-status-line`, `security/dependabot-expo-transitives`, `settings-revamp`.
- **2 look merged but hold work that is nowhere else**: `feat/games-active-turn-ux-20261120` (two commits after #13: the bomb game's heartbeat, 41 lines) and `codex/belgian-beers-mouscron` (one commit after #29: branded drinks, 92k lines, largely the same files as #41). Decide before deleting.
- **Keep**: `main`, `altstore` (releases are served from it), the nine open pull requests, and `phase-0/recon` (the October start, six commits that never went through a pull request).
