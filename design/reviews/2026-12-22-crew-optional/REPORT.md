# Report: the crew is something you add

## The problem, in one chain

Too much to set up, so nobody starts a party. No party, so drinks belong to nothing. So nothing shows, and the app looks empty or wrong. A crew is required at every step of that chain (`01-audit/AUDIT.md`).

One finding is not about comfort: an SOS sent without a crew reaches nobody, and the app says it was sent.

## The answer

The night belongs to the person. A party is the people who are there. A crew is a group you chose to keep, usually the next day, in one tap. Modes, rules, visibility, data and order of work are in `02-architecture/SYSTEM.md`.

| | Before | Built | Target |
|---|---|---|---|
| Shared night without a crew | Impossible | 2 taps and a scan, once signed in | same |
| Say yes to an invitation | 2 taps on another tab | 1 tap on the first screen | same |
| Drinks taken before saying yes | Lost for the party | Brought in | same, with undo |
| SOS with nobody to tell | "Sent" | Says so, shows the emergency numbers | same |
| Group kept after a night | Create, name, share, everyone types | One tap, one yes each | same |
| Crew steps in the arrival | Always | Only when an invite could not be accepted | same |
| Coming in with a code, no account yet | 17 taps, 11 screens | One form, then the party | same |
| Screens before the first drink | 8 as a guest, 15 with an account | Crew steps gone, the rest unchanged | 3 |
| Who is out, across crews and friends | One crew at a time, friends never | Unchanged | One list |

Taps were counted on the running app, with synthetic people. Nobody outside the project has tried it.

## Rejected

- **People first** (concept B): turns crews back into a switcher, and a filter can hide an invitation.
- **A thread per night** (concept C): unclear where the next drink goes, and an empty chat for someone alone.
- **A silent personal crew for everyone**: mixes unrelated friends in one group.
- **`crew_id` optional everywhere at once**: 17 tables, 36 server files and 74 client files in one go, and old app versions break.

## Risks

1. A hidden group must never open a profile the way a crew does. Guests are kept out of it, and `partyWithoutCrew.test.ts` compares what they see with what a stranger sees.
2. Drinks shown to friends can reveal health. Nothing is shared before the person answers, and the wording needs a check against `docs/PRIVACY.md`.
3. Merging the bars of several crews is the largest unknown, so it comes last.

## State of what is built

Reviewed twice by agents that did not write it: `07-qa/SCREENS.md` for the screens (52, then 82 / 100), `STATUS.md` for the server. It needs the server of this branch: with the one online today, a party still asks for a crew, and the place and "Garder ce groupe" stay hidden.

## See it

Open `05-prototype/index.html`. The light bar switches the situation and compares with today's app. Everybody in it is made up.
