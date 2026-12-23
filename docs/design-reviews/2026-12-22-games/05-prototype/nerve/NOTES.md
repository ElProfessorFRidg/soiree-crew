# Nerve: Ça grimpe, Le Péage, Face-à-face, Qui s'y colle
Open `index.html`. `game=crash|toll|face|finger`, or a full state name.
- crash: `state=crash-idle|count|run|exit|crash|allout|bust|award|end`, `m=` multiplier, `out=0,3` already out, `crash=` forced point.
- toll: `toll-guess|customs|pass|miss|customsmiss|arrived|barrier|end`, `who=` driver, `cp=0..4` gate.
- face: `face-hidden|lose|losetop|tie|end`. finger: `finger-wait|hold|chosen|named|ask|end`, `f=` fingers, `c=` chosen index, `step=0..2`, `who=`.
- All: `players name level drunk reduce lang=de still=1 bar=0 wasted=1` (first player) or `wasted=Lou`. `t=0` then `__tl.seek(ms)` freezes a payoff. On a computer, click to add or lift a finger.
## Objects and why
- Ça grimpe: a firework rocket. It climbs, it can only end in a bang, and one lit porthole per person tells who is still inside. The stake is on the hull and never moves. The name plates of the tower become the tiles during 3-2-1.
- Le Péage: your car from behind at a toll gate. The boom is the verdict: it opens, or it falls on the roof. Penalties are on the number plate, the five gates on the gantry, customs has a blue boom.
- Face-à-face: two steel gauntlets with the cards in the knuckles. The top half is the bottom one turned by 180 degrees. The weaker fist is flattened, its cards tear.
- Qui s'y colle: one mousetrap under each finger, ten colours. The duds go off empty, one snaps. A trap and not a match, because the deck already strikes one.
## Timings (ms). Every payoff is 890, input opens at 890, buttons change at 765 to 780
- Rocket: beats 700. Break 0, burst 60 to 380, pieces gone 620, words 270 to 510, slip 440 to 620, name tags tumble 300 to 750, dock moves at 560. Sky panel 620 per step.
- Toll, passed: sign turns 30 to 280, boom 250 to 420, gate goes by until 760, next one from 500. It goes on by itself. Missed: turn 40 to 360, boom lifts 280, falls 530, words 570, slip 650.
- Fists: wind-up 0 to 205, cards turn 110 to 310, hit 400, totals 310, torn cards 440, words 570, slip 660.
- Traps: settle 1600 in three floor colours. Duds 30 to 400, snap 430, words 560, slip 650, "whose finger" 780.
- Slip, verdict and wreck leave in 140. Reduce Motion: fades of 150. Drunk mode: cut to the end state.
## Payer block (`putPay`, plain boxes, no SVG except the tag and the glass)
- One row per person: tag, number, words, own "Gage" (44, 64 drunk). The text replaces the number in place and the row does not move.
- One payer: "Gage" in the dock (rocket, toll, traps). Face-à-face: always on the slip, because it is turned towards the payer.
- Four or more who owe the same: count, tags, number once, "Gages" opens one row each. If others owe another amount, they get rows under that block. Higher than its room, the slip scrolls.
- The name is left out on the car and in "Malik perd de 5.", where the scene writes it giant.
- Shelf at the end: rockets, cars, fists, traps, sized by penalties; everyone tied at the top is broken or burning.
## Moving parts at the peak
Rocket: flight 3 to 5 (rocket, 7 sky items on one distance, chutes), crash about 14. Toll: 10 passed, 12 missed. Fists: 16. Traps: 2 per dud plus 7.
## Mapping to React Native
- Everything moves by transform or opacity on views; Reanimated `withDelay` and `withTiming` on one shared clock per payoff. A sheet pauses that clock.
- Flame and smoke are 3 ready-made drawings shown in turn every 90 ms. The stake text changes only when it changes value. The sky needs one shared value.
- Pieces of the rocket: 4 `ClipPath` copies of one drawing, mounted at launch, not at the crash. Tiles and traps need gesture-handler or raw touches, one per pointer. iPhone follows 5 fingers.
- Haptics: select on beats, sips and floor steps, heavy on the hit, error when the slip lands.
## Differences from the spec, the engine or today
- Hits at the toll need no tap. After a penalty the button names the next driver ("Malik démarre").
- "À qui ?" comes before the slip: the paper lands once, with everybody on it.
- A sheet pauses the curve; the engine can only cancel the round.
- Qui s'y colle has no round limit in the engine: it ends by the back arrow. Low dock while fingers land.
- New texts: contre, repart, démarre, N personnes, Tout le monde, Gages, Le plus choisi. "Crash à 3", "Raté" and "perd de 5" are cut in two lines. German forfeits are fixtures.
- Not made: adding, removing or marking a player in the sheet, sharing, going to another game.
## Weak
- The rocket's smoke is a short plume, not a real curve. Two people leaving at once overlap for about 300 ms.
- Toll: the plate of the far car is about 9 px once arrived; the booth sign is half hidden after a miss; at 375 the car covers the first letter.
- Drunk, 375 x 667, 8 players: the slip takes most of the screen and the wreck is gone. The no-alcohol row is the tightest.
- Traps are bigger than a fingertip but a hand hides most of them; with 10 fingers they touch and one can leave the edge.
- Face-à-face: arms pass behind the header; a brick half next to Inès or Lou would contrast little (not tried).
- Tested in headless Chromium only: no real phone, Safari, frame rate, screen reader or real table.
