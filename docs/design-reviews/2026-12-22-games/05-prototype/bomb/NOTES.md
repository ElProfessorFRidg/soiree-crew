# La Mèche, prototype notes (version 3)
Open `index.html`. Force a state: `?state=idle|lighting|burning|passing|boom|paused|resuming|table|end` plus `t`, `at=ms` (freezes lighting, passing, boom; in burning one tick falls at 100), `still=1`, `holder`, `next`, `passer=index`, `cut=0..3`, `wasted=0,2` (player indexes), `ties=n` (end), `leave=ms` (exit frame, with `state=boom&still=1`), `rounds`, `fuse=ms`, `safe=top,bottom`, and the ones of SPEC.md.
## Timings and curves really used (ms)
- Same-tap lock 700 after lighting, a pass, next round, replay, a closed sheet and a one-payer "Gage", in every mode.
- Arrival 380. Next round: rolls in 250 `easeOut`, settles by 430; slip, verdict and wreck ride on its right edge and the burst is wiped behind it, all gone at 150 (drunk mode, Reduce Motion: a 150 fade). Lighting 450: spark 70 to 300, amber front 100 to 350, brick behind it 165 to 425, `bezier(.35,.2,.7,.8)`.
- Tick (engine rhythm, 650 to 350): squash 3 % and back in 160; rotation 1.5 to 3 degrees, back by 260; tag 60 late, first swing 3 to 6 degrees, damped; rope tip 30 late, about 4 px. Cracks open only on a tick.
- Danger steps at t .33, .66, .85: swell 5 % for 200, wall `#7A2A22`, `#8C3020`, `#9E3A20`, `#B0441F`. t is elapsed over the longest possible fuse, never the real one.
- Passing: old out 40 to 225, new in 150 to 350, still at 380, tag and rope 80 late, quiet at 640. The dock changes at 190. The new floor is laid by the trailing edge of the old bomb: edge to edge at 225.
- A boom that falls during a pass waits until 380 after the tap; the receiver has it, as the engine says.
- Boom 890: spark jump 0 to 100, held frame 100 to 180, pieces and shards from 180 (pieces gone at 450), tag gone at 390, "Boum" 290 to 500, name 400 to 560, bowl lands 560, slip 560 to 690 from 1.06, collar lands 760, buttons rise at 690 and work at 890.
- Tapping in the boom: unlock at 1290, then 400 of calm, 2000 at most. Pause count 2100, on the shell. Toast 5000, over the header. Reduce Motion: 150 fades, the boom fades in over the bomb. Drunk mode: cuts. Both keep the 890 lock.
## Geometry (pure functions, bomb space R = 172 in a 500 box)
- `layout()`, `band(name)`, `collar(tones)`, `lobes()`, `ropePath(g)` (also gives its crop box), `tagShape()`, `star()`.
- `cut(rim, inner, seed, order)`: fracture. Four sets in `CUTS`, one per round; the same lines give the cracks and the 6 pieces. `SWEEP(polygon, vector)`: amber thickness, 13 units towards the centre.
- `bowlArt(p)`, `neckArt()`, `stubArt()`: the wreck. `tagBack(w, h, cut)`: the slip; `payerRows()`: two payers, one line each if both hold, else two lines for both. `mini(p, r, n, hot)`: a bomb of the end shelf.
## Mapping to Reanimated + react-native-svg
- Transforms on views: roll, bomb, cord, tag, spark, 6 bits; boom: 3 stars, 6 pieces, tag, 10 shards, bowl, collar, 2 words, slip. Pieces 2 and 3 are drawn at 1.8 and start small, to stay sharp.
- SVG props: dash offset, strands and tip together every 55 ms, in an Svg cropped to the rope; heat scales every 60 ms (in the app: 3 views in a round clip); cracks on a tick.
- Name: `TextPath` on an arc, to test on Android. Mount the pieces when the fuse is lit, not at the boom. A resize rebuilds the drawings and replays each animation at its own time.
- Haptics: `select` on ticks and passes, `heavy` at 180, `error` at 690.
## Moving parts per state
Idle 0. Lighting 12. Burning 16. Passing 9. Boom 22 at the peak (180 to 450), 4 after. Paused 0. End 0.
## Choices that differ from the spec or from today
- Hottest wall `#B0441F` is above the spec range (`#96352A`), or the third step could not be seen. Cream on it: 4.9.
- The collar lands on the slip and covers the burnt corner; it passes over the paper, never over words.
- Extreme: names replace the button. 375 x 667 with 10 players or more: 4 columns, cells as wide as their name asks. Table and drunk mode: button and bomb both pass.
- Last round: the button says "Fin de la partie" and no one "rallume". End: a shelf of bombs sized by penalties, the first still hot.
- Header during the lighting wave and the exit: each word and icon takes the tone that reads on what is under it.
- New texts in 7 languages: `then`, `relit`, `tap`, `unit` ("Pénalités prises par chacun"), `and` (ties), and a cut in `boom`. Prototype: fr, en, de.
- For the app: prompts are still English in German, and the second button of the "Terminer la partie ?" sheet is narrow. Not changed here.
## Weak
- "Maximilienne": 60 px at 390, 55 at 375, 45 at 375 with 12 players in Extreme.
- 375 x 667, two payers, drunk mode: the slip takes the room and the wreck is under 90 px wide.
- Three payers or more are not drawn: this game has two at most.
- Around 310 the flying tag hides the "B" of "Boum" for about 40 ms. During a pass the spark crosses the header. When one tick is 350 apart, the tag has not finished its swing.
- Real phones, Safari, Android and a screen reader were not tested.
