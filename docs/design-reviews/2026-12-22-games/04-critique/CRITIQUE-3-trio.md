# Independent critique, "trio" prototype (wheel, minefield, deck)

**Verdict: not ready for the app. 74/100 overall, the bar is 85.** The look is no longer the problem: it is a real redesign, far above the baseline. What fails is the moment someone has to pay. With two or more payers the forfeit is never shown. On a mine, the loser's name is nowhere. In the deck, a penalty can be charged with nothing on screen.

I read `SPEC.md`, `BRIEF.md`, `SLOP.md` (sections 4 to 6 in full), `MOTION.md`, `DESIGN.md`, the engine files, and the current `MinefieldScreen`, `BigDeckScreen` and `PenaltyList`. I did not open `trio/NOTES.md`, `STATUS.md` or `04-critique`. I changed nothing in the repository.

## Scores
Grid from `critique-qa.md`. The scores are judgement, not measurement.

| | Max | Wheel | Mines | Deck |
|---|---|---|---|---|
| Tasks, ergonomics | 25 | 20 | 17 | 16 |
| Composition | 15 | 13 | 12 | 13 |
| Hierarchy | 15 | 13 | 10 | 10 |
| Actions, components | 15 | 12 | 10 | 10 |
| Visual coherence | 10 | 9 | 9 | 9 |
| States | 10 | 7 | 5 | 5 |
| Responsive | 5 | 4 | 4 | 3 |
| Accessibility | 5 | 4 | 3 | 3 |
| **Total** | 100 | **82** | **70** | **69** |

## P0

**P0-1. Several payers: the forfeit is never told (mines, deck).**
- Reproduce: Mines, open tiles 6, 7, 8, 11, stop, give 2 to Malik and 1 to Théo. Or a deck vote with Jade and Théo.
- Seen: Théo (no alcohol) gets only a small paper icon, never a forfeit text. Tapping "Gage" turns everybody's number into the same icon, still beside "gorgées ou un gage". The texts are drawn in the state but never displayed. One person cannot take the sips while the other takes a forfeit.
- This breaks the brief ("no-alcohol players get the forfeit directly"). It is also a regression: today's `PenaltyList` has one button and one text per person.
- Fix: one line per payer, with name, number, own "Gage" button and own text. From 3 payers, use a sheet or a scrolling slip.
- Proof: `390-m1after.png`, `390-m1forf.png`, `S-390-deck.png`.

**P0-2. End of a grid with sips given: no "Gage" button at all.**
- Reproduce: open all 21 safe tiles, give 10 to Malik and 10 to Théo.
- Seen: "10 Malik", an icon for Théo, and only "Grille suivante". The slip also covers "Grille terminée."
- The brief requires the forfeit button with every penalty.
- Fix: the same payer block as P0-1, before "Grille suivante".
- Proof: `end-gridend.png`.

## P1

1. **Mines, boom: the loser is not named.**
   - The sign flies away. What remains is "Mine.", "3 gorgées ou un gage", and one name, the next player ("puis Théo" when Inès lost). From across the table it reads as Théo's penalty.
   - Fix: keep the loser's sign, cracked or crooked, or put the name on the slip.
   - Proof: `390-m3boom.png`.

2. **Deck: a broken rule during a card is charged silently.**
   - Reproduce: active rule, draw a card, tap the rule strip, "Quelqu'un a craqué", Sam.
   - Seen: nothing on screen, then or after the card. Only the players sheet shows Sam +1. Today's screen shows the penalty.
   - Fix: land the slip over the card, or queue it for when the card leaves.
   - Proof: `S-rule.png`.

3. **Refused card, vote, given sips: the payoff happens on someone else's turn.**
   - After Jade refuses, the ground, dock and giant name are Malik's, and "Gage" (Jade's choice) sits beside Malik's "Piocher". Jade is a 32 px line. In mines, Malik's next tile wipes the slip.
   - SPEC says that in a payoff the dock "stays on the person concerned".
   - Fix: hold the payer's colour and name until the slip is dismissed. If that costs a tap, at least put "Gage" on the slip itself.
   - Proof: `390-d1refused.png`.

4. **Deck: swiping is dead on touch in Chromium.**
   - Six swipes as shipped, slow and fast, left and right: none registered. The browser sends `pointercancel` after the first move, because the card inherits `touch-action: manipulation`.
   - With `touch-action: none` injected on `#cd`, the swipes I tried worked, and a short drag snapped back.
   - iPhone Safari not tested. The React Native port is not affected, but whoever tries this page on an Android phone will find it broken.

5. **12 payers: the slip is unreadable.**
   - At 375x667, numbers and icons print over the names, and "Maximilienne" is microscopic.
   - Fix: if everyone pays the same, write "Tout le monde, 2". Otherwise use a list.
   - Proof: `S-k.png`.

6. **Wheel, 8 players and more: initials only.**
   - At 12 the slices read "I", "T", "L", "Z", "Mal", and seven colours are shared by twelve people. Nobody can follow their own slice, so there is no suspense.
   - Fix: full names written along the radius from 8 players.
   - Proof: `v-w12-390.png`.

7. **Card text too small when names are shown.**
   - Measured on screen: the long mini-game card is 11.4 px at 375x667 with 12 players in drunk mode, and 16.4 px at 390x844. With 6 players in normal mode it is 16.7 and 18.5 px. The card shrinks to make room for the names, in the mode where people read worst.
   - Fix: two steps, read the card full size, then "Qui prend ?". Or drop the illustration on long cards.
   - Proof: `x12l-375.png`.

8. **The end of the game contradicts the rules.**
   - The deck shows "0 cartes restantes", then refills to 40, while its own rules say the game stops at the last card. Grid 3 of 3 offers "Grille suivante" and goes back to grid 1. I reached both by forcing the counter.
   - With 12 players the header says "Grille 1 sur 3"; the engine's default is 4.
   - The last-grid label exists in today's app too, but there the game does end.
   - Fix: a "Voir le bilan" style last button and an end state.

9. **No "water or forfeit" state.**
   - The engine (`penaltyOffer`) offers water or a forfeit to a player marked wasted. The prototype has no such slip, and drunk mode still shows "2 gorgées ou un gage".
   - Seen for the drunk screens; the missing state is read in the code.

## P2

- **Boom:** the mine that exploded stays whole and shiny in the middle of a flat star. It reads as "a mine appeared", not "it blew up". SPEC asks for pieces and one wreck.
- **Boom on Lou or Inès:** the ground goes from crimson or rust to brick, so the colour shock is lost. Contrast between Lou's ground and the danger ground: 1.23.
- **Boom:** if tiles were already open, "Je m'arrête" stays lit for about 860 ms after the mine. Dim it at the tap.
- **Exits are cheap:** the lifted slice, the sentence, the slip, "Mine." and the big mine all vanish within one captured frame. Give them 120 to 160 ms.
- **Tile:** the question blinks out and comes back at each opened tile, and jumps from centred to left when the glass appears. Only change the number.
- **Tile:** a safe tile cracks at once, a mine after about 80 ms, so the suspense is tiny. Use the same first 200 ms for both.
- **Wheel:** the lifted slice hides the pointer, the proof of the result. The red board also disappears for about 330 ms before the sentence board arrives.
- **Slip wording:** "2 / Jade / gorgées ou un gage" reads in the wrong order. Put the name first.
- **Slip at 375 with two payers:** "gorgées ou" touches the outline.
- **Vote with 12 players:** the tick covers the end of "Malik" and "Hugo", and "Maximilienne" is 15 px, edge to edge.
- **Rule broken:** three taps, and nothing says the strip can be tapped. Today it is two taps with a visible button.
- **Wheel with 2 or 3 players:** six slices, while the rules say "Une part par personne". The odds stay equal; fix the text.
- **Reduce Motion:** the deck shows the next player's name for a frame before the card fades in. The wheel turns transparent and shows its stand. After a refusal the deck disappears, then fades in.
- **Drunk mode:** the wheel still spins for 2.4 s; SPEC says one cut. One tap gives all the sips with no undo.
- **"+1" drink feedback** is half hidden behind the minefield sign.
- **Card lift** covers the header subtitle for about half a second.

## Animations, filmed every 40 to 60 ms

| Animation | Judgement |
|---|---|
| Spin and stop | Good. Long, credible slowdown, flapper reacts to the pegs, small rock back. |
| Slice lifting out | The best moment of the three games. Clear by 200 ms. Weak only in how it leaves. |
| Tile opening | Correct and quick, but no tension, and the text below flickers. |
| Boom | Strong from 220 to 500 ms: sign thrown, clods towards the viewer. The end image is weaker than the blast. |
| Card turn | Very good. Real thickness and shadow, readable at about 400 ms. |
| Tear | Good and funny. The result is spoiled because the next player's name takes over before the penalty lands. |

## Three changes that would raise the quality most
1. **One payer block for all games:** name first, number, own "Gage", own forfeit text, a water version, built for 1, 2 to 4, and many people. It settles P0-1, P0-2, P1-2, P1-5 and P1-9.
2. **Keep the payoff on the person who pays,** name and colour, until it is dismissed: cracked sign on the mine, Jade's colour after her refusal.
3. **Design for the crowded, drunk table:** radial names on the wheel, card read full size before names are picked, a real end of game.

## Good, do not lose
- Each game is one object, recognisable at once, with the person's name painted large and the ground in their colour.
- One drawing style across all three: black outline, flat tones, no AI tells I could find.
- The lifted slice, the card turn, the tear, and the handcuffs and gloves in the two players' colours.
- "puis Malik" under the button.
- The screen for giving sips: big boards, counts visible.
- Solid behaviour: no page errors or sideways overflow in the runs where I checked. Mashing never broke a scene. A sheet paused the spin and it resumed. Resizing kept the result.
- "Maximilienne" fits on every main object, and German fits on the screens I looked at.

## Tested, and not tested
**Tested:** simulated touch in headless Chromium at 390x844 and 375x667, at least three turns per game and size, plus one wheel resize to 430x932. Some animations were filmed by seeking in time, others in real time. A few states were forced by URL or by setting a counter.

**Not tested:**
- Real phones, iPhone Safari, and frame rate on a mid-range Android.
- Haptics, screen readers, enlarged system text.
- Real people, a dark bar, reading at 1 m.
- The "hard" level. "Extreme" was only looked at, so the double mine was not played.
- Adding or removing a player mid-game (the prototype's sheet is read-only).
- The computer frame view, and languages other than French and German.
- Contrast beyond the few pairs I calculated.

**Proofs:** all captures are in `/tmp/claude-0/s/706817887012/scratchpad/critic-trio/`. Overview sheets: `S-390-mines.png`, `S-375-mines.png`, `S-390-deck.png`, `S-375-deck.png`, `S-vw-390.png`, `S-vm-390.png`, `S-vd-390.png`, `S-rule.png`, `S-sheets.png`, `S-k.png`. Films: `film-spinend.png`, `film-lift.png`, `film-tile.png`, `film-boom.png`, `film-turn.png`, `film-tear.png`, `film-swiperefuse.png`, `F1.png` (exits), `F2.png` (Reduce Motion).

**Decision for the owner:** P1-3 may cost one extra tap per penalty, against the brief's "same number of taps or fewer". I would accept it.
