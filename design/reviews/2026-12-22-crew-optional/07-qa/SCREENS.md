# Review of the built screens

Two passes by a reviewing agent that did not write the code, on the web build at 390x844, 375x667 and 320x568, levels 0 to 3, light and dark, six languages at 320 px. Everybody in the pictures is made up.

| Pass | Score | Blocking | Verdict |
|---|---|---|---|
| 1 | 52 / 100 | 1 P0, 12 P1 | Not ready |
| 2 | 82 / 100 | 1 P1 | "Fix N1 to N3 before merging" |

The score is one agent's opinion, not that of users. It was given before the last fixes below, which were checked by replaying the scenarios, not scored again.

## What the first pass changed

- SOS says "Prévenir" with an alert icon and names the people; the emergency number is the main button only when nobody can be told.
- Coming in with a code went from 17 taps over 11 screens to one form.
- The place is never chosen in advance. The QR code keeps its position while people arrive.
- "Je suis chez moi" is no longer the main button from the first minute. A guest sees neither "end the party" nor the silence setting.

## What the second pass changed

| Finding | Now |
|---|---|
| Keeping a group could fail without a word on the morning screen | The error shows, and the name offered always fits |
| Two "Rejoindre" buttons on the first screen, and a refusal in one tap | The first screen has one line leading to the Crew tab; refusing asks once; accepting says so |
| Two kept Saturdays had the same name | A group is named after its people |
| "Chez moi" said once elsewhere replaced the saved home | It takes the same new place twice (`homeRule.ts`) |
| Everything under the people jumped when someone came in | It slides, and the people already there no longer fade in |
| Small buttons at level 2 when a link opened the screen first | 64 px |
| The question after a night without a crew spoke of "le crew" | "les autres", in seven languages |
| The live party sat under "Soirées prévues" | "Ce soir" |
| Three amber buttons in the Crew tab | One at most |
| Alone at a party on a small phone, the code was under the tab bar | It comes before my drinks |

Found on the CI captures afterwards, and older than this change: an invitation nobody had answered showed "J'y vais" as already chosen, in pale text on a pale pill. It asks with two buttons now, and shows who is going or already there (from the base branch).

## Known and left

- 320x568, level 0: "Lancer une soirée" is under the fold.
- "Encore une pinte" is cut at 320 px. It was before this change.
- The date of birth starts on 15 June, so someone born that day has to change it and change it back.
- With several crews and no past party, the first crew is picked.
- Some greetings on the first screen speak of "le crew" to people who have none.

## Pictures

`host.png`: starting a party and seeing people arrive. `newcomer.png`: a code opened without an account, and without network. `morning-after.png`: keeping the group. `levels.png`: the screens at levels 1 to 3.

## Not tested

A real iPhone or Android phone, a real camera, VoiceOver, notifications, real people.
