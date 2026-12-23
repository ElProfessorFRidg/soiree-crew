# ADR 0007: a party does not need a crew

Status: accepted for the code, 2026-12-23. The redesign around it (one people tab, one map) waits for the owner.

## Context

Everything social required a crew first: create it, name it, share a code, everyone types it, then create a party in it. People who had not done that saw an app where nothing showed. The audit is in `design/reviews/2026-12-22-crew-optional/01-audit/AUDIT.md`. The worst effect was not comfort: an SOS sent without a crew reached nobody and the app said it was sent.

20 tables reference `crews`, 17 of them cannot be null, and app versions already installed always send and expect a `crewId`.

## Decision

- **A party can be created without a crew.** The server gives it a row in `crews` with `saved = false` that holds the host alone. `crewId` stays filled, so pots, photos, rounds, chat keys and installed app versions keep working.
- **Everyone else is a guest of the party** (`party_members.guest`, already used by open parties), never a member of that hidden row. Being in the same crew opens a profile, a chat and search; people who met once must not get that from each other.
- **Hidden rows never act like a crew.** They are left out of crew lists, public crews, profiles and exports, and nobody can join them with a crew code.
- **The way in is a code of the party** (`crew_invites.party_id`), shown as a QR code or a link by anyone who is there, dead when the party ends.
- **"Keep this group" comes after the night**, never during it. It sets `saved = true` with a name and sends each guest an offer (`crew_offers`). A person is in the crew only once they accept.
- **Rights follow the party, not the crew.** `PART_OF_PARTY` and `belongingTo` in `apps/server/src/context.ts` decide who takes part in the pot, the rounds, the game results, the cheers, the photos and the recap of a night.
- **A guest's rights end with the night.** Games, cheers and an SOS reach the people who were there, that night. Photos, quotes, pots and expenses can be added for a week. After that a guest reads, and settles what is owed. Someone the host blocks loses the night, over or not.
- **The night stays with the people who were there** (`parties.without_crew`, `SEES_NIGHT`). Someone who joins the kept crew later never sees it, and someone who refused is never shown to them. If the last person of that crew leaves, another person of the night holds it (`apps/server/src/handOver.ts`), also when two people leave at the same moment. The later nights of a kept crew go with the crew, as for any other.
- **Being put in a pot by someone met tonight gives nothing away.** A payment detail shows to crew mates, or to a person who owes its owner, once that owner has written themselves that they paid something for that person.

## Rejected

- `crew_id` optional in every table: 17 tables, 36 server files and 74 app files at once, and installed versions break.
- One silent personal crew per person: mixes unrelated friends in one group and leaves nothing clean to keep.
- Making guests members of the hidden crew: 82 queries read `crew_members` and would have made strangers visible to each other.

## Consequences

- A new query that means "people of the same crew" keeps reading `crew_members`. A query that means "people of tonight" goes through `PART_OF_PARTY`.
- A crewless party earns nothing on crew leaderboards or territories: there is no crew to earn it for.
- A new app on a server without migration 060 cannot start a party without a crew. The app says so and points to the crews.
- `apps/server/src/partyWithoutCrew.test.ts` holds the privacy promise: a one-night guest sees no more of the others than a stranger does.
