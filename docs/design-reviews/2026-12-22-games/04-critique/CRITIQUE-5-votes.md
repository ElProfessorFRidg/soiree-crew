# Independent critique, "votes" prototype (À bout portant, Jamais de la vie, Le Verdict, Vérité ou cap)

**Verdict: not ready for the app. 77/100 overall, the bar is 85 with no P1.** No P0. Six P1. The drawing and three of the four payoffs are at the bomb's level. What fails is the drunk table: a double tap wipes the verdict before anyone reads it, and the giant hand has almost no light contrast with its ground.

Judged: `votes/index.html`, md5 `a141beb9…`, unchanged during the review, against `SPEC.md` md5 `db312621…`. I had not opened `votes/NOTES.md` when I wrote this.

## Scores
Grid from `critique-qa.md`. Judgement, not measurement. Overall is the plain average.

| | Max | Point | Never | Verdict | Truth |
|---|---|---|---|---|---|
| Tasks, ergonomics | 25 | 18 | 20 | 18 | 18 |
| Composition | 15 | 13 | 13 | 13 | 13 |
| Hierarchy | 15 | 11 | 13 | 13 | 11 |
| Actions, components | 15 | 10 | 11 | 10 | 10 |
| Visual coherence | 10 | 9 | 9 | 9 | 9 |
| States | 10 | 7 | 7 | 7 | 6 |
| Responsive | 5 | 3 | 4 | 4 | 5 |
| Accessibility | 5 | 2 | 4 | 4 | 4 |
| **Total** | 100 | **73** | **81** | **78** | **76** |

## P0
None seen. Every path completes, and every payer gets a name, an amount and a forfeit.

## P1

**1. A double tap plays the next action, in all four games. Worst in drunk mode.**
SPEC, "Same tap": 700 ms in every mode, never less in drunk mode. Here drunk mode locks for 150 ms. Real time, two taps on the same spot:

| Mode | Two taps on | Gap | Result |
|---|---|---|---|
| Drunk | "Rendre le verdict" | 200 ms and more | Verdict gone, next pair on screen |
| Drunk | "Ouvrir les trappes" | 200 ms and more | Fall and slip gone, next card |
| Drunk | "Valider", "Je veux l'entendre" | 350 ms | Penalty gone, next question |
| Drunk | "Cap" | 350 ms | Card marked "C'est fait" unread |
| Drunk | "Refuser" | 350 ms | "Gage" chosen by accident |
| Normal | "Question suivante" | 350 ms | Countdown starts before the question is read |
| Normal | "Théo contre Inès" | 450 ms | New pair closed at once, nobody voted |
| Normal | "C'est fait" | 500 ms | The next person's door opens |
| Normal | "Je veux l'entendre", "Valider" | 600, 650 ms | Penalty gone |

- The sips are still charged (read in the code: `pay()` runs before the screen goes), so people pay for something they never saw.
- Fix: one 700 ms lock in `play()` and in the cut branch, for any button that lands under the same finger. The payoff slip should get at least that in drunk mode.
- Evidence: `dbl.txt`, `dbl2.txt`.

**2. Point: the hand, the hero of the game, has no light contrast with its ground.**
- Computed foam red `#C03A28` against the grounds: Jade 1.08, Malik 1.09, Inès 1.07, Lou 1.11, Sam 1.00. The sleeve on Lou is 1.44. Only a 3.5 px ink line holds the shape.
- In greyscale the hand is gone and only its text floats; the bomb next to it stays solid. Expect the same with the screen dimmed, or for someone who confuses red and green (not tested with people). On Lou's crimson it is weak even in full colour.
- Fix: a lighter foam (cream or bright yellow with ink text), or a thick cream rim like a real foam finger. Aim for 3:1 on all seven grounds, and do the same for the sleeves.
- Evidence: `S-grey.png`, `m-08lou.png`, `m-09ines.png`, `contrast.txt`.

**3. Point and Verdict: at the limit, a tap does nothing.**
- `game=point&state=record`, tap Sam: 6 fingers for 6 players are already in. Nothing moves and nothing says why.
- `game=verdict&state=votes`, tap Jade: the code shakes the weights left in the foot, but none are left, so nothing is seen.
- To correct a mistake you must first guess that the small minus comes before the new tap.
- Fix: the touched board shakes its head, and the minus buttons jump once. Show the fingers still to give in Point, as the Verdict weights do. When all are in, "Valider" should say so by a visible change.
- Evidence: `dead.txt`.

**4. Truth: a refusal has no payoff, and its end picture lies.**
- Refuse: the paper goes back, both doors close, a slip lands on them. The picture is the "choose a door" screen again, with the same name.
- The doors invite a second choice. Tapping "Vérité" there does not open it: it clears Jade's penalty and moves to Malik.
- It is the only one of the four payoffs without a hit.
- Fix: a refusal needs its own state. For example both doors slam and get boarded up, or the chosen door spits the paper back crumpled. Doors ignore taps until "À Malik".
- Evidence: `m-01refused.png`, `m-02door-tapped.png`, `film-D-refuse.png`.

**5. "Wasted" is one flag for the whole table.**
- `?wasted=1` gives water to every payer (`rowsOf` reads `OPT.wasted`). SPEC: "A state is per person, never one flag for the table". The app decides per person (`PenaltyList.tsx`).
- The real case, one person on water, one on sips, one on a forfeit in the same slip, cannot be shown, so nobody has checked it.
- With 4 or more payers the grouped slip ("4 personnes, 1 gorgée") has no place for a wasted person.
- Fix: `wasted` on the player, `?wasted=Malik`, and a line of their own in the grouped slip, as Théo has.
- Evidence: `v390-ptwasted.png`, `v390-vdgages.png`.

**6. 16 players on a small phone: targets under 44 px and one name nobody can read.**
- Point, recording: name boards are 43 px high at 375x667 and 40 at 360x640. In drunk mode they get smaller: 39 and 36.
- "Maximilienne" is 11.3 px (375) and 10.5 px (360) on the trapdoors, drunk mode included, and 13.4 px on the secret card even at 390. The short names around her are several times bigger.
- Fix: in drunk mode give the grid the room (question on one line, button at 88 px). Set a floor of 16 px: long names on two lines, or a cell two columns wide.
- Evidence: `meas.txt`, `v375-nv16drunk.png`, `v375-pt16drunk.png`, `S-zoom.png`.

## P2

**All games**
- **Ties name one person.** Jade and Malik both refused once: "Le plus de refus : Jade, 1", and only Jade's door is broken though both show 2. SPEC: name up to three, else drop the line. `m-19tie-end.png`
- **Two numbers that disagree at the end.** "Malik, 9" above a hand that says 7; "Jade, 3" above a door that says 6. One counts fingers or refusals, the other sips, and neither has its unit. Write the unit in the line above the shelf.
- **Buttons that are not actions.** "Théo contre Inès" reads as a title and "Malik lit" as a statement. Try "Juger Théo et Inès" and "Malik, lis la suite".
- **Lost from today's app:** adding or removing a player (the sheet is read-only) and "Autres jeux" at the end (the text exists in the file, unused).
- **French spacing:** U+202F is never used; `typo()` puts U+00A0 before "?", "!" and ";". VOICE.md asks for the thin one. The gaps look wide in the big type ("On pointe !").
- **Orphans:** "un" alone on a line of the Cap card, "bar ?", "réveil ?". Balance the lines in `block()`.
- **Reduce Motion:** Point and Verdict first show an empty coloured room, Never empty trapdoors, with the next button already there. Cross-fade from the old scene. `S-reduce.png`

**Point**
- **Zero starts with a cheap cut.** The giant hand vanishes and a hand of about 100 px floats alone in an empty room for 100 ms. Start it at the size of the hand it replaces. `film-A-zero.png`
- **360x640, 16 players:** "Touche pour lire, sans montrer" is cut by the name cuff. The longest question also touches the cuff at that size. `v360-ptsecret16.png`, `v360-ptlong.png`
- **"5 doigts" above "3 gorgées"** with no reason given, while the rules say "Chaque doigt se paie". In Normal only the most pointed pay, 3 at most. The copy comes from the app; fix it there too.

**Never**
- **The slip leaves with its "Gage" labels jumping** to the top left of the buttons for 140 ms. `film-B-next.png`
- **The bin is a blank red slab** during the whole fall, and the blocks simply vanish behind it. Let one or two stick out. That is the joke.

**Verdict**
- **The scales come apart.** On a tie, at 280 ms, both chains hang about 25 px below the beam. `f-C-tie-0280.png`
- **The change of pair is a mess for 140 ms:** four names, two scales, "Coupable" and the header on top of each other. Let the old scene leave first. `f-C-next-0070.png`
- **No vote count.** Today's screen shows numbers. With 14 weights in a pile nobody can check. Put the number on each pan. `v390-vd16.png`
- **"Coupable" hides the beam's end and half the pivot,** and the other person's board is cut by the screen edge.
- **360x640, drunk, tie:** the end of "Maximilienne" slides under the other board. `v360-vdMM.png`
- **"Égalité." has a full stop, "Coupable" has none.**
- **A resize during the verdict changes the announced pair** ("Théo contre Sam", where the same run without a resize gives Inès): the code draws the pair again. Keep the first draw. `m-23resize.png`

**Truth**
- **The door you did not choose is the one that explodes.** After "Cap" the screen is full of blue rubble and the red door is a sliver. Funny once, confusing across the table. Keep more of the chosen colour in view.

## Animations, filmed every 70 ms

| Payoff | Judgement |
|---|---|
| Point, jab | Very good. The name leaves the list, each finger knocks it, the slip lands at about 490 ms. |
| Point, "On pointe !" | Great end image, weak first 100 ms. |
| Never, fall | The best of the four. Latches, tumble, thud, slip. Slightly long: next button at about 800 ms. |
| Verdict, guilty | Strong hit and tilt, and the light side's weight flies up. Nothing on the scene answers for the first 130 ms. |
| Verdict, tie | Good idea, broken chains. |
| Truth, door | Spectacular, and readable by 490 ms. |
| Truth, refusal | Flat. See P1-4. |

## Against the bomb
- **Equal:** outline, name boards, slip, dock, weight of the objects.
- **Behind:** contrast (the bomb is near-black on a mid ground and reads at any brightness), tension before the payoff, and end pictures. "Boum" changes the whole room; here only the ground colour changes.

## Three things that would raise the result most
1. One 700 ms same-tap rule, strictest in drunk mode (P1-1).
2. A foam hand that stands out by light, not only by hue (P1-2).
3. A real refusal in Vérité ou cap, with its own picture and its own hit (P1-4).

## Keep
- **Point:** fingers coming from every side to jab the name. Nobody needs to read to know who lost.
- **Never:** the block that hangs crooked as soon as someone owns up, then the fall.
- **Verdict:** votes as weights you throw, and a room split in the two players' colours.
- **Truth:** two doors, one choice, understood in under a second.

## Tested, and not tested
**Tested,** headless Chromium with simulated touch:
- One scripted round of each game at 390x844, 375x667 and 360x640. No page error.
- 768x1024 opened only: it shows the 390x844 phone frame, not a tablet layout.
- Double taps in real time at 390x844; films by stepping the page's own clock.
- 23 forced variants per phone size: 2, 3, 12 and 16 players, Maximilienne, long texts, drunk, wasted.
- These held: swipes, scrolling a long slip, a sheet opened mid-verdict and mid-countdown, end after the last card.

**Not tested:** a real phone, Safari, haptics, frame rate on Android, screen readers, large system text, the round timer, German beyond the team's own captures, real people, a dark bar, reading at 1 m. Contrast was calculated for the listed pairs only.

**Evidence:** `/tmp/claude-0/s/706817887012/scratchpad/critic-votes/`. Play-throughs `S-play390.png`, `S-play375.png`, `S-play360.png`; variants `S-v390.png`, `S-v375.png`, `S-v360.png`; films `film-*.png`; scripts `play.js`, `dbl.js`, `dbl2.js`, `film.js`, `misc.js`, `last2.js`.
