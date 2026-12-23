# Critique 8: bomb prototype, version 3 (gate)

**Gate not passed: 89/100, no P0, one P1.** The score clears 85. The five P1 of critique 4 are gone. One new P1 came with the moved toast; the fix is small.

Judged: `05-prototype/bomb/index.html`, md5 `2a90df37…`, against `SPEC.md` as of today. The maker's `NOTES.md` was not opened. I read the source diff between v2 and v3.

| Criterion | v2 | v3 | Why |
|---|---|---|---|
| Tasks, ergonomics | 19/25 | 22/25 | Same-tap rule holds on every main button. The cup breaks it (P1). |
| Composition | 13/15 | 14/15 | Two payers fit at 375, wreck still readable. |
| Hierarchy | 13/15 | 14/15 | Name, amount, words, button, in that order, per person. |
| Actions, components | 10/15 | 13/15 | One "Gage" per row. Toast covers the header buttons. |
| Aesthetic coherence | 9/10 | 9/10 | The new wreck reads as a broken shell, no longer a bowl. |
| States | 7/10 | 9/10 | Wasted and no-alcohol are per person. |
| Responsive | 4/5 | 4/5 | Name still small in Extreme at 375. |
| Accessibility | 4/5 | 4/5 | Header stays readable in the lighting. No screen reader test. |

## P1, new
**A second tap on the cup cancels the drink just added.** The toast now lies over the header, and its "Annuler" lands exactly on the cup.
- Reproduce: tap the cup twice, 200, 350, 600 or 1200 ms apart, at 390 (normal and drunk), 375 or 430.
- Seen: after the first tap the element under the finger is "Annuler"; the second tap closes the toast, with no message. 16 tries out of 16.
- Breaks the "Same tap" rule of the spec. Someone adding two beers ends with none. Inferred: the prototype stores no drink, it only closes the toast; in the app this tap would undo the drink.
- Fix: put "Annuler" on the left, away from the cup, and ignore it for 700 ms.

## P1 of critique 4: all fixed
1. **Double tap.** Light, pass and next round ignore a second tap at 250, 350, 480, 600 and 680 ms and accept it at 760, in normal, drunk and Reduce Motion. "Gage", last round and "Rejouer" hold at 350 and 600 ms (normal and drunk).
2. **Two payers.** `state=boom&level=extreme&passer=1`: one slip, one row each with name, number and own "Gage"; the dock keeps "Manche suivante" only.
3. **Second row.** 375, `holder=Malik&passer=0&name=Maximilienne`: no overflow, words on one line at 21 px. Forfeit text 17 px (seen for Théo). Drunk mode buttons 64 px. Drunk forfeit at 20 px: read in the CSS, not seen.
4. **Wasted.** `passer=1&wasted=1`: Jade "3", Malik a blue glass and "Un verre d'eau ou un gage". Per person.
5. **Exit.** Filmed every 25 ms: the new bomb rolls in and pushes the payoff out in about 150 to 175 ms, no empty room. Drunk mode cross-fades.

## P2 of critique 4
- **Fixed, seen:** prompt stays during the resume count; names keep their place in Extreme with an outlined empty cell; a bomb caught by the boom arrives first, then blows; unit written on the end screen; record line left out on a wide tie; "puis" hidden when the button names the same person; header readable in the lighting wave; spark no longer cut; close button pinned in the 12-player sheet; Reduce Motion boom fades from the bomb.
- **Not re-tested:** the bomb redrawn cold after a resize. The source now restores its heat.
- **Open:** see below.

## P2, open
- **Toast hides back, "?" and players for 5 s** while the fuse burns. The spec asks for this place; make the toast narrower so that back stays free.
- **Name on the bomb: 45 px** for "Maximilienne" at 375, Extreme, 12 players (spec 56). Name buttons there are 44 px high (brief asks 56 for a main action).
- **"Terminer la partie ?" sheet:** the button that ends the game is still narrow and left-aligned over a full-width one.
- **Players sheet counts sips as "pénalités"**: "3 pénalités" after one boom. Same wording as the app.
- **German game shows English cards and French forfeits.** Content gap, not design.

## For the React Native port (from the source, inferred, not run)
- "En pause" and the count use `paint-order` to put the outline behind the letters. Check it in react-native-svg; if missing, draw the text twice.
- The exit uses a clip that moves with the bomb: plan a clipped container, not an animated clip path.
- The header changes colour icon by icon in the lighting wave: measure positions once, not per frame.
- The 700 ms rule belongs in one shared button lock, not in each screen.

## Tested
- Real time, touch: a 3-round game at 375 (pause, boom, bomb touch, last round, end), removing the loser, cup double taps.
- Controlled clock: double-tap table, films of lighting, exit, pass into boom, Reduce Motion boom.
- Stills: 390, 375, 430; French, German, English.

## Not tested
- A real phone, Safari, haptics, Android speed, screen readers, large text, real players.
- 430 beyond the boom and the end-game sheet. English beyond that sheet. German beyond one two-payer boom.
- Burn and ordinary pass were not re-filmed: judged on the v2 films; the v2 to v3 diff shows no change to tick or roll timing.

Evidence (this machine only), `/tmp/claude-0/s/706817887012/scratchpad/critic-bomb3/`: `G1.jpg` payoffs and end, `G2.jpg` exits and pass into boom, `G3.jpg` pause, toast, 12 players, sheets, `G4.jpg` lighting and Reduce Motion, `a4.png` wasted; scripts `gaps.js`, `cup.js`, `last.js`, `t.js`.
