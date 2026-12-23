# Votes team: notes on the four prototypes

`index.html` is one file, no network. `?game=point|never|verdict|truth`, `&state=` (names of the files in `shots/`, see below), `&players= &who= &level= &drunk=1 &reduce=1 &lang=de &wasted=1 &still=1 &bar=0`.
Added for tests: `last=1` (last round), `long=1` (longest texts of the app), `timer=30`, `votes=2,8`, `fingers=1,4,0`, `guilty=1,3`, `sim=1` (phone safe areas).
States. never without a state = the card. point: idle read count zero record0 record result tie nobody secretName secretOpen secretChoice secretHeard secretKept end. never: guilty fall all pass end. verdict: vote votes verdict tie none end. truth: choose truth dare swipe done refused end.

## The objects, and why
- **À bout portant: a red foam hand.** It carries the question on the palm and the reader on the cuff. 3, 2, 1 is printed on the palm, then it turns to point at you. One tap on a name = one hand comes in from the edge. Payoff: every counted hand jabs the name. The secret card is the same hand, closed.
- **Jamais de la vie: a trapdoor machine.** Each name stands on a flap. Owning up unlatches yours, nothing more. Everybody falls together when the traps open.
- **Le Verdict: scales.** A name on each pan, the room split in their two colours. A vote is a weight thrown from the foot (the weights left there are the votes left). The gavel hits the heavy pan and that person's colour takes the room.
- **Vérité ou cap: two doors.** Choosing opens one and shatters the other. Refusing sends the paper back in and the door slams.

## Timings (ms: totals measured in the page, the rest read in the code)
| | total | input locked | slip lands | biggest moment |
|---|---|---|---|---|
| Point, 4 hands | 692 | 632 | 452 | hands every 74, last hit 432 |
| Never, fall | 900 | 780 | 590 | flaps 0 to 130, fall 350 |
| Verdict | 860 | 800 | 580 | gavel hits at 250, scales swing 360 |
| Truth, door | 750 | 710 | none | crack at 166, paper out from 360 |
| Truth, refused | 750 | 710 | 520 | paper in 230, slam at 380 |
Exits 140. Next card 320 to 460. Count 4 x 700. Drunk: one cut (150 fade). Reduce Motion: 150 fades.

## Payer block (SPEC, new rules), `pay.js` part of the script
`payer(rows, {named, own})` gives height and drawing. One payer whose name the scene already shows: big slip, "Gage" in the dock. Otherwise one line each. Four or more who owe the same: number once, names on tags, "Gages" opens a sheet. Different amounts: lines that scroll, always cut in the middle of a line so that the rest is guessed.
In each game the ground, the dock and the big name wait for the main button, which names who is next ("Malik lit", "Théo contre Inès", "À Malik").

## Moving parts to port (react-native-svg + Reanimated)
- Everything is transform and opacity on whole layers; one shared value per layer, `withDelay` + `withTiming`. Static SVG inside each layer, never animated paths.
- Scales: ONE shared value (tilt). Beam rotation and both pan positions derive from it (`ends(t)`).
- Doors: `perspective 700` + `rotateY`, origin on the hinge (translate, rotate, translate back). The 8 pieces are 8 copies of the door, each under its own `ClipPath`: render them only for the 450 ms of the break.
- Split ground: a CSS gradient with a hard stop here, two plain Views in the app. Wipe: a scaled disc.
- One colour (light in the doorway) is animated: replace it by a second rectangle and its opacity.
- Text is fitted by measuring (`fit`, `block`): port with the font's advance widths, not with `adjustsFontSizeToFit`.

## Differences from the app or the brief
- One more tap in Jamais de la vie when somebody owned up (open the traps, then "Malik lit"), none when nobody did. One more in Vérité ou cap after a refusal ("À Malik"). One more on a secret card (read, "Cacher", name): the text is alone on screen at full size.
- "Tout le monde" is written without the name tags. The end screen keeps "Partager" (app) but drops "Autres jeux": the back arrow does it.
- New strings: "puis", "Ouvrir les trappes", "Malik lit", "À Malik", "Théo contre Inès", "Tout le monde", "4 personnes", "Gages", "4 doigts", "Coupable" alone. German cards and new German strings are mine, not reviewed.
- Vérité ou cap has no last round in the engine: it ends only from the back arrow.

## Weak, or not made
- 16 players on 375 x 667: "Maximilienne" is about 10 px on her flap. Readable by her, not across the table.
- With 3 payers or more the slip hides the lower flaps: the empty holes are half the joke.
- First frame of the Point payoff stretches the name (60 ms, a row becoming a sign).
- The upper left hands pass behind the header text; still readable, but busy.
- Long forfeits (150 characters) are 17 px on four or five lines.
- Not made: sharing, adding or removing a player, "not enough players" end, sound. The players sheet is read only.
- Not tested: a real phone, Safari, frame rate on Android, screen reader, big system text.
