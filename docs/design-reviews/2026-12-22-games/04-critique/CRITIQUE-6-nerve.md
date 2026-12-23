# Nerve prototype (crash, toll, face, finger): independent critique

**Verdict: 72/100. Not into the app (bar is 85, no P0, no P1).** The four objects are clear and drawn in the bomb's world. What fails is truth at the payoff: the finger game can point at the wrong person, drunk mode can erase a result nobody has read, and two games show two different numbers when someone pays.

Judged: `05-prototype/nerve/index.html`, md5 `e6e159ae…`. I did not open `nerve/NOTES.md`. Scores are judgement, not measurement.

## Scores

| Grid (critique-qa.md) | Max | Crash | Toll | Face | Finger |
|---|---|---|---|---|---|
| Tasks, ergonomics | 25 | 19 | 19 | 18 | 13 |
| Composition | 15 | 13 | 12 | 11 | 12 |
| Hierarchy | 15 | 11 | 11 | 10 | 9 |
| Actions, components | 15 | 11 | 12 | 11 | 10 |
| Visual coherence | 10 | 9 | 9 | 7 | 9 |
| States | 10 | 7 | 6 | 7 | 6 |
| Responsive | 5 | 3 | 3 | 4 | 4 |
| Accessibility | 5 | 3 | 3 | 3 | 3 |
| **Total** | 100 | **76** | **75** | **71** | **66** |

Overall 72, the plain average.

## P0

**P0-1. Finger: the sprung trap can land on somebody else's finger.**
- Where: `endGeom()`. The chosen trap is moved to fit its large size; the finger does not move.
- Steps: 390x844, six real touches at (90,300) (300,250) (200,410) (215,545) (70,600) (320,620), third one chosen.
- Seen: the trap goes from y 410 to y 546. The snapped cheese is exactly under finger 4, and finger 3 is outside the bar. The screen says "Celui-là." about the wrong person. Proof: `g-chosen-marks.png` (green ring = chosen finger).
- Size of it: up to 146 px measured on a column of positions (y 400 goes to 546, 700 to 560, 160 to 267). In a simulation of random, well spaced fingers with the same formula, another finger is closer to the final cheese in 15% of rounds with 3 fingers, 26% with 5, 38% with 8.
- Fix: the cheese stays at the touch point, always. Grow the trap from there, let it run off the edge, cap the scale, and move the words instead. Keep a ring at the touch point after the fingers lift.

## P1

**P1-1. All four: the 700 ms "same tap" rule is not applied, and drunk mode is the worst.**
- `play()` cuts the lock to 150 ms in drunk mode and Reduce Motion; "next" unlocks at 320 to 420 ms in normal mode. SPEC: 700 ms in every mode, never less in drunk mode.
- Real double taps, drunk mode:
  - Face, "Retourner" twice at 215, 300, 450 or 650 ms: the round is charged and gone, already on round 2.
  - Toll, "Continuer" twice at 216 to 600 ms: a new guess is played and a new penalty charged.
  - Crash, a finger that arrives on a name 200 ms after the crash hits "Manche suivante": six people charged, verdict never read. This is the exact moment when everybody is hammering.
- Normal mode: "Manche suivante" twice at 467 ms flips the next Face round; "Continuer" twice at 455 ms plays a Toll guess; at 362 ms the next rocket launches.
- Fix: one lock of 700 ms after any tap that puts a new button under the finger, separate from the length of the animation. After a crash, at least 900 ms in drunk mode.
- Proof: `tap.js` and its output (table above). Source: `play()`, `unlock`.

**P1-2. Toll, drunk mode and Reduce Motion: a right guess shows no result.**
- Steps: `?drunk=1&state=toll-guess`, guess right.
- Seen: the scene jumps to the next gate. "Passé." is never on screen in 900 ms, and the drawn card is never shown as the answer: it is already the new left card beside a new "?". Reduce Motion also shows one empty green frame. Proof: `m-drunkhit.png`, third row of `S-red.png`.
- Fix: hold a still "hit" state (both cards, raised boom, "Passé.") for about 900 ms, then cut to the next gate.

**P1-3. Face and Toll: two different numbers at the moment of paying.**
- Face: "Malik perd de 5." giant, then "3 gorgées" under it. The cap is not explained. Proof: `shots/face-02-lose.png`.
- Toll: "3 pénalités" on the plate, "1 gorgée" 40 px below. Proof: `shots/toll-03-miss.png`.
- Fix: one number per payoff. Face: "Malik perd." and the slip. Toll: the plate drops its count during a miss, or falls off the car.

**P1-4. Crash: the first one out pays and nobody is told why.**
- `state=crash-allout`: "Tout le monde est sorti à temps." and right under it "Jade 1 gorgée". In a normal crash Sam, who got out, sits in the same list as the people who were caught.
- Fix: a reason on that row: "Premier dehors" before the 1, and put the row apart from the caught ones.

**P1-5. Crash: nothing climbs, and the tension stops at 3.**
- Real flight with the crash forced late: the rocket stays at the same place, the same size, for the whole run. The number stays at 1 for 4 s. From 3 (6.3 s) to the end of my recording (x11, about 7 s more) sky, rocket and number are the same picture. Proof: `S-fly.png`, second row.
- The game is called "Ça grimpe" and is about nerve. The bomb has heat, cracks and wall tone; here there is only a colour change, twice.
- Fix: steps driven by elapsed time only, never by the crash point: the rocket rises from the bottom to the top of the scene, plates loosen, the hull reddens, smoke thickens, a bolt leaves. Keep steps coming after the cap.

**P1-6. Finger: before naming, there is no forfeit, and the no-alcohol player is offered sips.**
- `state=finger-chosen`: "2 gorgées ou un gage" with no "Gage" button. It appears only after "C'est le doigt de qui ?", a grey optional button beside a large amber "Nouvelle manche". Théo sees "2 gorgées" until someone names him.
- Fix: "Gage" on the slip from the first frame, without a name. Naming stays optional, for the count.

**P1-7. Finger: trap colours are other people's colours.**
- Traps take the seven player colours in order of landing. In my run the chosen trap is peach, Inès's colour, for a finger that may be anybody's; then the sheet offers a peach "Inès" button. Proof: `g-chosen.png`, `g-ask.png`.
- In this app a colour is a person. Drunk people will press the matching one.
- Fix: neutral wood traps told apart by a pattern or a big number, colour only once the person is named.

**P1-8. Face: the header is drawn over the top gauntlet.**
- At rest the cuff outline touches "Manche 1 sur 10". During the wind-up (about 70 to 350 ms) title, round, "?" and players icon sit on the pale green cuff: contrast 1.42:1, 2.54:1 on its shade. Jade's name is mixed with the title. Proof: `v-390-fhid.png`, `f-face-0140.png`.
- Fix: start the top half 16 px lower and pull the wind-up away from the header by scaling, not by moving up. Same on the bottom: Malik's name is cut by the dock.

**P1-9. Face: the loser's gauntlet, the hero of the payoff, is hidden.**
- It is squashed to 36% and three quarters covered by the slip and the words. What is left is a grey strip about 40 px high. On a tie, "Égalité." covers both hands. The hit itself (about 420 to 560 ms) is good, then the wreck disappears.
- SPEC asks for one clean wreck. Compare `bomb/shots/07-boom.png`: words, then wreck, then paper, each with its own room.
- Fix: words above, crushed gauntlet whole with its cuff and name in the middle, paper below. The name on the cuff then replaces the printed one.

**P1-10. Crash, Hard and Extreme: names change place when the best exit gives its penalty.**
- `level=extreme&state=crash-award`: Inès is removed, so Théo jumps from right to left, Lou from left to right, Sam takes the whole last line, in the area people were just hitting. A late tap there gives sips to a friend, with no undo. Proof: last frame of `film-crashAward.png`.
- SPEC: table order, and an empty outlined cell for the person who cannot be picked.
- Fix: same grid, same cells, Inès's cell empty.

## P2

**Crash**
- Hull nose on the brick sky: 1.71:1; the rocket melts into the danger ground at the most tense moment. Use a colder top sky, or a cream nose.
- A sheet pauses the flight, but closing it restarts at once (x10.85 to x11.43 in 0.3 s). Give the bomb's "2, 1".
- Drunk tiles with 8 players: 76 px high at 390, 66 at 375 and 360; the rule is 88. The engine's own comment says 6 players at that level: apply it.
- 360x640, drunk, 8 players: the slip scrolls and cuts Théo's row in half. In "Gages", "gorgées" touches the button and "Fermer" is cut by the screen edge (`n-360-slip.png`, `m-360-gages.png`). Pin "Fermer", put the words under the name.
- Names in the group block are 17 to 18 px on small phones, the smallest text of the payoff.
- The first jump puts two parachutes on top of each other when two people leave together (Malik half hidden by Lou).

**Toll**
- Busiest scene of the set: gantry, two cards, question, mountains, road, booth, sign, boom, car. The question repeats the card that is 20 px above it, and the mountain outline runs through its second line. Drop the mountains behind the text, cut the question to "Plus haute ou plus basse ?".
- A miss keeps the green ground. No colour shock, so from across the table hit and miss look alike. Use the danger ground.
- 360x640, Maximilienne: the header takes three lines, its top is cut and its last line touches the gantry. On the crash the boom hides the end of her name (`v-360-tmiss.png`). One line with a shrinking name; boom above the name.
- "Noir" on the dark dock: 1.35:1 for the button shape. Give it a cream outline.
- End: Malik and Zoé both missed 6 times, the line names only Malik. SPEC: name everyone who ties.

**Face**
- Coldest object of the four: about half the drawn surface is grey steel, and the owner rejects grey. The top hand reads as a lamp or a robot before it reads as a fist. Paint the gauntlets in the player's colour, keep steel for rivets and edges.
- The cards come out of the finger ends, which hides half of the value. Show the full card above the fist.
- The players sheet lists six people in a duel of two.

**Finger**
- "Plus personne ne bouge..." is printed over the traps placed at the top (`g-hold.png`). Move it to the free half or into the dock.
- Resting traps with five fingers already touch; at ten they overlap and one is cut by the edge.
- After naming, the name is written twice, on the trap and on the slip.

**All**
- Three games share the same payoff picture: brick ground, spiky star, outlined cream words. The bomb's cream and amber flash is stronger and has no outline on its letters. Give each game its own flash.
- Reduce Motion: one empty ground frame before the fade in Toll and Face (`S-red.png`). Cross-fade from the old scene.
- Shelf numbers have no unit (9, 6, 6). Put "gorgées" once in the line above.
- 768x1024: a phone frame in the middle of a black page. Fine for a demo, not a tablet layout.

**French**
- "que Roi de pique" has no article: machine French. "que le roi de pique", or cut it.
- Question "Plus haute / plus basse", buttons "Plus haut / Plus bas": same gender on both.
- "Sorti à 1" under Inès: use "Dehors à 1".
- "Lancer la courbe": there is no curve any more. "Mettre à feu".
- "..." must be "…". No em dash, no caps, no slogan found. These strings come from the app's `fr.ts`, so correct them there too.

## Device risk, to settle before building
iPhones follow five touches at once, as far as I know; past that the system may cancel them all. When I send a touch cancel, all traps vanish (5 to 0) with no message. The screen promises up to "10 doigts", and the table has eight friends. Test on a real iPhone. If confirmed, state the limit on screen, or let people play in two groups.

## Three changes that raise quality most
1. **The payoff never lies:** cheese stays under the chosen finger, one number per payoff, a reason for the first one out, a visible "Passé." (P0-1, P1-2, 3, 4, 6, 7).
2. **One real 700 ms lock**, the same in every mode, not tied to the animation (P1-1).
3. **Give Crash and Face what the bomb has:** steps of danger during the wait, and a whole wreck that stays in view (P1-5, P1-9).

## Keep
- **Crash:** name tags thrown out of the explosion onto their own row, and parachutes with names.
- **Toll:** the boom that starts to lift, then comes down on the roof; the bent bumper.
- **Face:** the top half turned for the person opposite, slip included.
- **Finger:** traps that snap empty one after the other before the real one.

## How it was tested
- **Real time, simulated touch, headless Chromium:** a crash flight with 8 players and two exits in one touch event (both registered), a six-finger round through CDP, 48 double-tap or late-tap runs, "Gage" and "Gages", sheets, pause and resume. No page error.
- **Films:** 9 payoffs, one frame every 70 ms, by seeking the page's own timeline. This shows the drawing, not the frame rate.
- **Forced stills:** 20 states at 390x844, 375x667, 360x640 and 768x1024, and drunk mode at the first two. Most were read on contact sheets, 12 at full size.
- **Simulation:** the 15, 26 and 38% figures only.
- **16 players:** the page only has 12 names, so `players=16` gives 12. The catalogue stops at 8 (crash), 10 (toll, finger) and 2 (face), so 16 is not a case for these games.

**Not tested:** real phones, Safari, haptics, frame rate on Android, screen readers, large system text, a complete ten-round game, "Difficile" level, real people, a dark bar, reading at 1 m. German only seen on the maker's sheets.

**Evidence**, all in `/tmp/claude-0/s/706817887012/scratchpad/critic-nerve/`: films `film-*.png`; sheets `S-finger.png`, `S-fly.png`, `S-red.png`, `S-misc.png`, `S-v-390.png`, `S-v-375.png`, `S-v-360.png`, `S-v-768.png`, `S-vd-390.png`, `S-vd-375.png`; scripts `finger.js`, `tap.js`, `fly.js`, `red.js`, `misc.js`, `stills.js`, `films.js`, `mc.js`. Paths starting with `shots/` are the maker's, in `05-prototype/nerve/`.
