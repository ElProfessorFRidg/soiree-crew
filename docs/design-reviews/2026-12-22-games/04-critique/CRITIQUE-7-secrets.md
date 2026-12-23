# Independent critique, "secrets" prototype (L'Intrus, Les Taupes, Dessine vite, online)

**Verdict: 77.5/100. Not into the app yet (gate 85, no P0, no P1).** The drawing is at the level of the bomb. What fails is the job of these games: keeping a secret, and surviving a second tap. One P0 and nine P1, all local; none needs a new concept.

Judged: `secrets/index.html`, md5 `054f60eb…`, unchanged during the review, against `SPEC.md` as it stands now. `NOTES.md` was read after my own findings.

## Scores
Grid from `critique-qa.md`. The scores are judgement, not measurement. Overall is the plain mean.

| | Max | Intrus | Taupes | Draw | Online |
|---|---|---|---|---|---|
| Tasks, ergonomics | 25 | 17 | 20 | 15 | 20 |
| Composition | 15 | 14 | 13 | 13 | 12 |
| Hierarchy | 15 | 12 | 13 | 11 | 12 |
| Actions, components | 15 | 11 | 11 | 9 | 12 |
| Visual coherence | 10 | 9 | 9 | 9 | 9 |
| States | 10 | 8 | 8 | 6 | 8 |
| Responsive | 5 | 4 | 4 | 4 | 4 |
| Accessibility | 5 | 3 | 4 | 3 | 3 |
| **Total** | 100 | **78** | **82** | **70** | **80** |

## P0

**P0-1. Draw: a double tap on "Lancer le chrono" makes someone win.**
- Steps: `?game=draw&state=peek`, tap the button twice in the same place.
- Seen: "Inès a trouvé." on a blank sheet, the word revealed to all, a point each to Inès and Jade, Jade's turn spent. In normal mode at gaps of 280, 350, 450 and 600 ms (not 200); in drunk mode from 200 ms ("Lou").
- Cause: the name tags appear under the same finger, locked for 240 ms (150 in drunk mode). The spec says 700 ms in every mode. There is no way back, so any brush on a name while drawing costs the same.
- Fix: 700 ms lock on the whole new dock. On the result, a quiet "Annuler" for 5 s that takes the points back and resumes the clock.
- Proof: `dbl-draw-0.png`, `dbl-draw-1.png`, script `dbl.js`.

## P1

**L'Intrus and Les Taupes**

1. **A double tap on "Cacher, tout le monde a vu" skips the talk.**
   - The second tap lands on "Passer au vote". Normal mode: from 350 ms. Drunk mode: from 250 ms. Same missing 700 ms rule.
   - Fix: 700 ms lock on the discussion dock.
   - Proof: `dbl.js`.
2. **A 40 ms tap counts as "seen".**
   - Everybody taps a phone by reflex. The door barely moves, no word can be read, yet "Cacher et passer" lights up. The person passes without knowing their word, or that they are the intruder. The engine's rule is "Nobody passes a card they have not looked at".
   - Fix: count as seen after about 500 ms open. On a short tap, the door bumps and the hint stays.
   - Proof: `short-intrus.png`.

**L'Intrus**

3. **The intruder can be spotted from afar.**
   - With the screen reduced to 78 px wide then enlarged, everyone's card is one big word and the intruder's is a grey block of three lines plus one. A neighbour needs no reading. Today's app has the same leak, but a safe promises better.
   - Fix: same layout for all: small line, one giant word, small line. Intruder: "Ton mot" / "Aucun" / "Catégorie : Boulangerie". Others: "Ton mot" / "Croissant" / a third line of the same length.
   - Proof: `E-intrus-blur-thumb.png`, left half.
4. **The finger sits on the word.**
   - The wheel says "press here". Its hub is at y = 472; the word is drawn at about y = 455. A thumb drawn at scale hides the middle of "Croissant" and most of the category. Lifting the finger shuts the door. (Overlay on a capture, not a real hand.)
   - Fix: hang the card in the top third of the hole and move the wheel to the bottom third, or let the handle be the hold zone. Les Taupes gets this right: finger low, word high.
   - Proof: `E-intrus-blur-thumb.png`, right half.

**Les Taupes**

5. **People change place after each vote.**
   - Malik goes out, Inès jumps into his spot, everybody shifts. One tap there eliminates someone. The spec asks for table order with an empty cell kept.
   - Fix: leave a dug hole, without a sign, where the person was. Better joke too.
   - Proof: `T390.png` (row 2, frames 3 and 5), `X-exit-taupes.png`.

**Dessine vite**

6. **The secret word stays on screen when the app goes to the background.**
   - Lift the cover, hide the page, come back: "un phare" is still there. The other two games wipe theirs. The cover is a toggle, so a phone put down stays readable.
   - Fix: shut the cover on blur, on any sheet, and after about 5 s. In the app, also cover the screen when it becomes inactive (app switcher).
   - Proof: `bg-draw.png`, `sheet-draw.png`.
7. **One stray touch ruins the drawing.**
   - A second finger or a palm on the sheet joins both touches in one stroke: a solid red wedge. "Effacer" sits right beside "Annuler", wipes everything at once, and undo brings nothing back (19 strokes, 0, 0).
   - Fix: follow the first pointer only. Make the wipe undoable, and move it away from undo.
   - Proof: `palm.png`, script `last.js`.
8. **Time up: the payer is not named.**
   - The title says "Temps écoulé.", the slip has no name. The only name is on the broken pencil: 60 px for Jade, but 22 px at 390 for Maximilienne. The bomb writes "Boum sur Jade." giant. The spec drops the name from the slip only when the scene writes it giant.
   - Fix: name in the title ("Temps écoulé pour Jade.") or a named row on the slip.
   - Proof: `V4.png`, last frame.
9. **The end screen misreports who won.**
   - Three people tied on 2 points: it says "Meilleur score : Jade, 2 points". The spec asks for all ties up to three, and with one turn each ties will be common.
   - Below "Lou, 3 points", the shelf shows Inès on top with a bare 4. Those are penalties, with no unit, so Inès looks like the winner.
   - Fix: name the ties, add "Pénalités prises par chacun" as on the bomb. Same missing unit on the two other shelves.
   - Proof: `V1.png` (row 2, frames 5 and 6), script `meas.js`.

## P2

**L'Intrus**
- **Winning and losing look the same.** Intruder caught or not: same brick red, same safe, same moth. From 1 m nobody knows who won. Use the table's teal when the crew wins, as Les Taupes does.
- **The best gag is too short.** One empty box among five "Croissant" is fully visible for 70 to 140 ms (filmed every 70 ms) before Malik's safe covers it. Hold it 250 ms, and take the time from the empty red room that follows (`FILM-i-wrong.png`).
- **After looking, the title still says "Passe le téléphone à Jade."** while Jade must pass it to Malik. Name him on the button: "Cacher, je passe à Malik".
- **Exit:** everything fades, then an empty room for about 150 ms. The bomb pushes the old scene out (`X-exit-intrus.png`).

**Les Taupes**
- The two-word note is glued to its top border at 375 and 390, and the claws are cut by it (`Z.png`).
- "Lou n'était pas une taupe": two "Lou" signs are visible at about 630 ms, one flying, one fading in (`FILM-t-wrong.png`).
- The lamp's beam appears for a frame as a flat wedge before its disc (`FILM-t-caught.png`).

**Dessine vite**
- The pencil already shows a full wooden fracture while it is still in one piece, 200 ms before the snap. Keep the thin cracks until then (`FILM-d-timeup.png`).
- **Sheet size:** 364 x 400 with 6 at 390, good. 349 x 224 with 12 at 375. In drunk mode with 12: 349 x 168 at 375, and 334 x 141 at 360 x 640, 20% of the screen. From 8 players, use one button "Quelqu'un a trouvé", then the names. It costs one tap.
- The point each player earns is never shown after "Lou a trouvé.".
- Tool targets are 43 px wide at 360. In drunk mode they stay 46 px wide at 390.
- The coral countdown is 3.2 to 4.1:1 on the player grounds. Fine at 34 px, weak in a dark bar.

**Online**
- "Inès une église" reads as a broken sentence. Write "Inès : une église".
- With the keyboard open the pad falls to 61% of the width, with empty bands on both sides, just when people look at the drawing.
- The entry page is a settings form on paper, with three uneven gaps at 390.
- "Égalité en tête, personne ne gagne" has no full stop, the other verdicts do.

**All**
- A vote is one tap with no undo, on cells 60 px high (12 players, drunk mode, 375). The drunk-mode target is 88. Today's app is also one tap.
- "Maximilienne" is 16 to 18 px in the 12-player votes; the spec minimum is 18 to 20.
- During a payoff the dock still says "Touche la personne accusée." for 0.8 s.
- In drunk mode a sheet opened over an open safe or a lit helmet does not shut it: the word is there again when the sheet closes (`CHK.png`, script `chk.js`). `NOTES.md` says a sheet shuts it.
- Reduce Motion and drunk mode: one empty coloured frame before the fade (`XB.png`).
- Removing any player restarts the whole round of looks; the engine only does so when a hidden role leaves.
- "Touche pour voir le mot, seul" is stiff and masculine. Try "Touche pour voir le mot. Toi seulement."

## Payoffs, filmed every 60 to 70 ms

| Payoff | Judgement |
|---|---|
| Intruder caught | Strong. Blows, then the door in your face. The moth is the right joke. |
| Wrong accusation | Best idea of the set, thrown away in about 100 ms. |
| Mole dug up | The best one: shovel, clods, helmet, paws, light, verdict in the light. |
| Innocent dug up | Clear and funny. The boot is readable from afar. |
| Word found | Good tear and pin. |
| Time up | Strong snap, spoiled by the fracture drawn too early. |

## Against the bomb
Same outline, tones, dock and slip: it is one family. Two gaps. The bomb is alive while people wait; a shut safe or helmet does nothing. The bomb says who pays in giant letters; Draw does not.

## Three changes that raise the result most
1. **One "same tap" rule of 700 ms** on every new dock, plus an undo on "found" (P0-1, P1-1).
2. **A secret that holds:** same card for everybody, word above the finger, "seen" only after a real look, cover shut in the background (P1-2, 3, 4, 6).
3. **Dessine vite, who pays and who wins:** name in the time-up title, honest end screen, one-finger ink, undoable wipe (P1-7, 8, 9).

## Keep
- **L'Intrus:** the safe with the name on it, and the door that flies at the viewer.
- **Les Taupes:** finger on the helmet, word in the light. The clearest gesture of the three.
- **Dessine vite:** the pencil as player, clock and loser.
- **Online:** the code on the pad with one pencil per person, and the final scores as pencils.

## Secret, what held
- Before the touch the word is not in the page. On release it is wiped before the door shuts. A hidden page wipes it in both word games, drunk mode included.
- Dragging the finger off the door keeps it open; a second finger on the screen did not pass the turn.
- Twelve taps in a row during a mole payoff: one elimination only.

## How it was tested
- **Simulated touch, real time**, headless Chromium: one L'Intrus round at 390 x 844 and at 375 x 667; two Les Taupes rounds at each size; two Dessine vite turns at 390 with 6 players and at 375 with 12; online from the lobby to a found word at 390. No page error, no sideways overflow where checked.
- **Payoff films** by seeking in time; exits, Reduce Motion and drunk mode with the page slowed 12.5 times.
- **Forced stills**: 68 captures, including 12 players, Maximilienne, German, wasted, 360 x 640. At 768 x 1024 the page only shows a phone frame, so no tablet layout was judged.
- "Background" was simulated by events, not by a real app switch.

**Not tested:** real phones, Safari, haptics, frame rate, screen readers, large system text, real people, a dark bar, reading at 1 m. Other online players are fixtures.

**Decisions for the owner:** the two-step "Quelqu'un a trouvé" from 8 players (one more tap), and an undo after a vote.

**Evidence**, all in `/tmp/claude-0/s/706817887012/scratchpad/critic-secrets/`: play-throughs `M1.png`, `M2.png`, `T390.png`, `T375.png`, `DR390.png`, `DR375n12.png`, `ON.png`; leaks `L1.png`; variants `V1.png` to `V5.png`; films `FILM-*.png`, `XA.png`, `XB.png`; scripts `*.js`.
