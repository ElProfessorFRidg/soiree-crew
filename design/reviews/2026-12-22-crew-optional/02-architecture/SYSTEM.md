# The system: a crew is something you add

## One sentence

The night belongs to the person, a party is the people who are there, and a crew is a group you chose to keep.

## Six rules

1. **My night exists by itself.** A drink belongs to a person and a time. It shows in my night and my history whether or not anybody else is around.
2. **A party is people plus a time.** Adding one person starts it. The name, start and end have defaults and can be changed later. No crew is needed.
3. **A crew is a kept group.** It adds: invite everyone in one tap, a leaderboard, bosses, a lasting pot, its cards, its chat and its history. Nothing else in the app asks for one.
4. **One place for people.** Potes lists everyone I know once: friends, crew mates, people from my parties. Nobody switches crew to see who is out.
5. **Showing is not counting.** Everything I may share shows. A board only counts drinks taken with someone of that crew, under the same checks as today. Drinking alone shows beside the figure and never earns a point.
6. **The app asks when it matters.** Name and birth date at the first invitation. "What do your friends see when you drink" when the first friend arrives. Nothing of that at install.

## Modes

Nobody picks a mode. The app works it out from who is there.

| Mode | How you get in | What Soirée shows | What is missing on purpose |
|---|---|---|---|
| Alone | Open the app | The figure, the drink buttons, "T'es avec qui ?" | Party tools: there is nobody to share them with |
| With friends tonight | Someone scans, opens a link, or I tick two names | The party, who is there, round, pot, photos, going home | Leaderboard over time |
| Invited, says nothing | A friend invites me | The invitation, on the first screen. One tap also brings in what I already drank | Nothing is shared until I answer |
| Passing through | I open a link without having the app | A first name and a birth date, then the party | Profile, crews, settings |
| One crew | I keep a group the next day, or make one | Same screen, plus "invite the whole crew" in one tap | Nothing |
| Several crews | Same | Same screen. People are labelled by crew, not split by crew | The crew switcher |
| Does nothing at all | Logs drinks, ignores the rest | Works | No nagging. One question the next day at most, and only after a shared night |

The lazy path is the design target: the crew is made **after** a good night, from the people who were there, in one tap. Today it has to be made before.

## Taps

Counted on the real app and on the prototype. Typing not included.

| Task | Today | Target |
|---|---|---|
| Screens before the first drink, guest | 8 | 3 (welcome, consent, weight) |
| Screens before the first drink, new account | 15 | 3, the account comes with the first invitation |
| Start a shared night, no crew | Impossible | 2 taps, then they scan |
| Start a shared night with my crew | 3 taps and a scroll, on another tab | 3 taps, from the first screen |
| Join the party I am invited to | 2 taps, on another tab | 1 |
| See who is out, two crews and friends | 2, friends never shown | 0 to 1 |
| Turn tonight's group into a crew | Create, name, share a code, everyone types it | 1 the next day, one confirmation each |

## Who sees what

| | Me | People at the party | Friends and crew mates | Crew board |
|---|---|---|---|---|
| Drink at a party | yes | yes | what I chose | counts if someone of that crew was there and the drink passes the checks |
| Drink outside a party | yes | no | what I chose: my drinks, only that I am out, or nothing | shown beside the figure, 0 point |
| Blood alcohol figure | yes | as today, if I share it | never | never |
| Place | yes | yes | only through the party I am in | never |

Until the question is answered, nothing leaves the phone's owner. The existing `presence` and `drinks` audiences store the answer, so no new setting is needed. The wording of the consent must be checked against `docs/PRIVACY.md` before release, because drinks can reveal health.

## Keep, move, merge, replace

| Today | Becomes |
|---|---|
| Crew tab | **Potes** tab: status, who is out, crews, others. The crew has its own page |
| Status tiles in each crew, "Je sors, qui vient ?" | One status for everybody. "Avec qui ?" replaces the call |
| New party form | The same "Avec qui ?" sheet, with a day. Mood, hours and name move behind the party's gear |
| Crew strip on Soirée | People strip: party, invitation or who is out |
| Drink buttons in the scroll | A fixed bar. An invitation must never slide under a thumb aiming for the drink button |
| SOS at the bottom of the scroll | Always visible, top right. It names the people it will reach |
| Crew page: 1,800 px | Four views: tonight, leaderboard, pot, nights. The crew chat is in its header |
| Découvrir, crew code | "Rejoindre un crew", at the end of the crews in Potes |
| Crew feed, stickers, reports | Same screens, opened from the crew's gear (not drawn in the prototype) |
| Week calendar, polls | On the crew page, under tonight |
| Bars per crew | One map: places I know through anyone. Crew chips only filter, from two crews up |
| Five visibility screens in the arrival flow | One question later, details in Moi |
| Everything else (figure, food, levels, curve, games, cheers, recap) | Unchanged |

## Data: the careful way

20 tables reference `crews`, 17 cannot be null. Three ways were weighed.

| Option | Good | Bad |
|---|---|---|
| Make `crew_id` optional everywhere | Honest model | 17 tables, 36 server files and 74 client files at once. Old app versions reject a party without `crewId` |
| Give everyone a silent personal crew | Small change | Mixes unrelated friends in one group. The next day there is nothing clean to keep |
| **A party without a crew gets a hidden group of its own** (chosen) | Pots, photos, chat, SOS and cards keep working. `crewId` stays filled, so old versions keep running. "Garder ce groupe" turns it into a crew with its history | Hidden groups must never act like crews. See below |

`crews.saved` (default true) separates the two. As built, the hidden group holds the host alone and everyone else is a guest of the party (`party_members.guest`). The first plan put everybody in the hidden group; keeping them out means the trap below cannot open by forgetting a filter.

**The trap.** 82 queries read `crew_members`, and being in the same crew opens a profile, chat and search. Someone met once must not become a crew mate. So the "same crew" test has to live in one server helper that only accepts `saved` crews, with a test that a one-night guest sees no more than a stranger. When a group is kept, each person confirms; until then they are not in it. See `docs/adr/0007-crew-is-optional.md`.

**Drinks.** Attach on every change that can matter: answering, creating or moving a party, a late sync. A drink sent after closing belongs to the party if it was drunk before closing. One party at a time per person: joining another leaves the first, which stays listed so I can go back. This fixes F3 without touching the anti-cheat times (`logged_at` stays).

**Boards.** Count by who was there: any party where at least one other member of the crew was present, whatever group it was made from. This also removes the need for two parties when two crews go out together.

**SOS.** Recipients are the people at my party, then friends and crews. The answer carries the number reached. At zero, the app says so and shows the call buttons. It never says "sent". Once an alert is out, the button keeps saying so on every screen that has it, and cancelling takes a one-second hold in another place than the send button: in the prototype a double tap first cancelled the alert it had just sent.

## Where the person is

Five answers: at a bar, at my place, at someone's place, outside, or not known. The phone works it out from three things it already has: its own position, the home saved on it, and the bars it knows. It proposes, a tap confirms, and only the words leave the phone.

| Where | What changes |
|---|---|
| At a bar | The party carries the bar's name and links to its page |
| My place | The others read "Chez" and my first name. I am not asked whether I got home |
| Someone's place | Pick whose. Same effect for that person |
| Outside | The party says so |
| Not known, or position refused | Nothing is guessed. The four answers are one tap each |

The position is read when a screen asks for it, never in the background for this.

## Two rules found while testing the prototype

- **A message never covers a button someone may be aiming for**, above all the way home. Messages sit above the fixed bar and move with it.
- **A fast second tap never does a second thing.** After a removal the same spot stays inert for a moment, so a double tap removes one drink, not two.

## Order of work

Each step ships alone and leaves the app usable.

0. **Repairs, no redesign.** Built. SOS recipients and the zero case, late attachment of drinks, the invitation on Soirée, a way out of the new party dead end.
1. **Potes and Soirée** (not started) on today's data: merged list, one status, fixed drink bar, crew page.
2. **Parties without a crew**: hidden groups, link, QR and typed code are built. Friends invited by name, boards by presence and the visibility question are not.
3. **Keep this group** is built. The arrival lost its crew steps; the rest of the short arrival is not started.
4. **One map** (not started). The largest unknown: the same bar can exist once per crew, with its own reviews and bosses, and must be merged without losing either.

Built on top of PR #60, whose migration is 052 (#42 also uses 052), so these are 053 and 054. Chat for parties without a crew has to be checked with #52.
