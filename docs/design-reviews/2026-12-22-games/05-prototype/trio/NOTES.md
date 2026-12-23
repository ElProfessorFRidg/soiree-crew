# Trio prototype, version 2: wheel, minefield, big deck
Open `index.html`. Parameters: `game=wheel|mines|deck`, `state=` (names of `shots/`), `players=2..12`, `who=`, `level=`, `drunk=1`, `wasted=Malik,Lou` (drunk mode marks the first player by default), `reduce=1`, `lang=de`, `still=1`, `t=0..1`, `left=1` (cards), `grid=3`, `bar=0`, `sim=1` (phone insets).
Motion uses transform and opacity only. The base style is the end state, so Reduce Motion, drunk mode and stills end on the same picture.

## Payer block (to copy): `payerBlock(rows, o)`, section 6b
- `rows`: `[{name, colour:{c,d}, sips, kind:'sips'|'forfeit'|'water', forfeit}]`. `forfeit` is the drawn text; for kind `forfeit` it is there at once.
- `o`: `drunk`; `named:false` when the scene writes the one name giant; `gage:false` when the only "Gage" is in the dock; `everybody`; `sheet` (always rows); `w`.
- Returns HTML, touches nothing. 4 or more with the same sips: count, number once, tags, "Gages" (sheet, one row each). Otherwise rows; it scrolls past its maximum height.
- `Pay` holds the state: `show`, `gage(i)`, `sheet`, `drop(rows, back)` for a broken rule over the scene, `close`.
- End shelf: `End.draw()` and one drawing per game in `SHELF`.

## Timings (ms)
- Spin 3680 (170 back, 5 turns, 230 rock). Drunk and Reduce Motion: 600 with the button down, then one cut or a 150 fade. Result 800, unlock 700.
- Safe tile and mine: same first 200 (sink, cracks at 80, tremble). Safe: next tap at 220.
- Boom 930, unlock 880: flash 200 to 290, brick at 200 under it, 6 pieces 340 to 400, wreck 290 at 310, "Mine." at 430, broken sign 440 to 680, slip at 610, buttons 810.
- Refusal 660, unlock 560. "Malik pioche" 780, unlock 700: halves fall 170, slip 140, turn as before. Names 330. Payers 440, unlock 330. Shelf 620, unlock 430.
- What leaves: `ghost()`, 140 (150 to 200 for boards and cards). Reduce Motion: `snap()`, a picture of the old screen fades out in 150.

## Reanimated + react-native-svg
- One Animated.View per moving part around a still Svg; only the tear line under the finger animates an SVG prop. Pre-mount the boom: 22 layers.
- Spin: one shared value, the flapper derives from it. Card: two faces, rotateY, perspective 2800. Tear: two ClipPath copies.

## Deviations
- The wheel has no turn order: its line stays "Joueurs et pénalités", and it only ends from the back sheet.
- 2 and 3 players: names repeat over 6 slices, same odds. The rule "Une part par personne" is then false: text to change in the app.
- 12 payers on one card: the block covers the lower part of the card. On a small screen the rule strip leaves while names are picked.
- "Le plus de refus" (deck record), "Craqué ?", "Malik pioche" and "À Malik" are new texts. German cards and forfeits are fixtures.

## Weak or not made
- 375x667, drunk, 12 players and a rule on: the longest card falls to 18 px (SPEC 20). It holds everywhere else tried.
- 12 players: colours repeat after 7; the winner's crown hides the start of the names beside it; on the shelf the smallest names are 14 px.
- One gap of 40 to 86 ms at 4x slowdown just after the tap on a mine, while the tile rests pressed. Never tested on a real phone.
