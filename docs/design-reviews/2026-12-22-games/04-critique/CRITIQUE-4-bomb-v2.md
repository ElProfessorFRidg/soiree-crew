# Bomb prototype: independent critique

**Verdict: 79/100. Not into the app yet (bar is 85).** The drawing and the boom are ready. What fails is who pays when two people pay, and double-taps in drunk mode. I found no P0. The P1 list is short and local, and none of it needs a redesign.

Judged: `index.html`, md5 `0203b082…`, unchanged during my review. `05-prototype/SPEC.md` changed on disk while I worked (23:01, after the prototype's 22:58). I judged against the new text. P1-2, P1-3 and P1-4 come mostly from its new "Payer block" section, so the maker may not have had those rules.

| Grid (critique-qa.md) | Score | Why |
|---|---|---|
| Tasks, ergonomics | 19/25 | Every path completes. Drunk double-tap fires the next action. |
| Composition | 13/15 | Bomb dominates. Wreck shrinks to a trinket with two payers at 375. |
| Hierarchy | 13/15 | Holder readable at once. Two-payer amounts are ambiguous. |
| Actions, components | 10/15 | Two identical "Gage" buttons; payer block off spec. |
| Aesthetic coherence | 9/10 | Real identity, far above the baseline. |
| States | 7/10 | Wasted and two-payer states incomplete. |
| Responsive | 4/5 | One row breaks at 375. |
| Accessibility | 4/5 | Contrast lost briefly at lighting; no screen reader test. |

## P0
None seen.

## P1

**1. In drunk mode a double-tap plays the next action.**
- Reproduce: `?drunk=1&fuse=60000`, tap "Allumer la mèche" twice, 330 to 350 ms apart.
- Seen: the bomb is already on Malik and Jade never played. Confirmed in real time at 330 ms, and at 350, 400 and 480 ms with a controlled clock.
- "Manche suivante" twice at 350 ms or more lights the next fuse.
- In normal mode the same happens at 480 ms, not at 400.
- Cause (source): the lock is 300 ms in drunk mode against 450 ms normally, and the new button lands under the same finger. The engine's own rule for "same tap" is 700 ms.
- Fix: 700 ms lock after lighting and after next round, in every mode, and never shorter in drunk mode.

**2. Extreme, two payers: unclear who owes what and which "Gage" is whose.**
- Reproduce: `?state=boom&level=extreme&passer=1&still=1`.
- Seen: the big slip says "3 gorgées ou un gage" with no name. Just below, "Malik 1 gorgée". The only name on the slips is the person who does not owe 3.
- One "Gage" sits in the dock (the loser's), an identical one in Malik's row.
- Fix: one slip with two equal rows (name tag, number, text, own "Gage"). The dock keeps only "Manche suivante".

**3. The second payer's row is under-built.**
- 375 px, `holder=Malik&passer=0&name=Maximilienne`: text breaks into three lines ("gorgée / ou un / gage") and the button runs into the slip's right border (button edge 351 px, slip edge 353). At 390 it also takes three lines.
- The forfeit text is 15 px; the spec asks 17, and 20 in drunk mode.
- In drunk mode the row button is 44 px high; the spec asks 64.
- Fix: allow a two-line row (name and button above, amount or forfeit below).

**4. Wasted player: no blue glass of water, and only the loser is handled.**
- `?state=boom&wasted=1`: plain black text on the slip. The spec asks for a glass drawn in blue.
- `level=extreme&passer=1&wasted=1`: the loser gets water, the passer still gets "1 gorgée". The real app decides this per person (`PenaltyList.tsx`), so a wasted passer must never be shown sips. The prototype only has one global flag, so that state is undesigned.
- Fix: draw the glass and make the flag per player.

**5. The payoff leaves in one frame, onto an empty room.**
- Reproduce: boom, then "Manche suivante", filmed every 40 ms.
- Seen: full burst, then the next frame is a bare green room. The bomb is only an edge at 40 ms and readable from about 80 ms.
- It is the one cheap cut in the game, and the spec forbids it (120 to 160 ms exit).
- Fix: slip, verdict and wreck leave in about 140 ms while the new bomb rolls in and pushes them out.

## P2

- **Toast covers the game while the fuse burns.** Tap the cup during a burn: it hides the spark and rope, and at 375 the top of the prompt, for 2.6 s. DESIGN.md gives an undo toast 5 s. Put it above the dock or over the header.
- **Resuming hides the prompt.** "2", "1" replace the card, so the words come back only when time is already running. Keep the prompt and put the count on the bomb.
- **Extreme: the name buttons move after every pass.** At 12 players the order went from "Malik, Inès, Théo…" to "Zoé, Karim, Léa…". Nobody can learn where a friend is. Keep a fixed table order and drop the holder.
- **Boom just after a pass looks unfair.** With the boom under 120 ms after the tap, the screen shows Jade, then in one frame Malik's bomb already going off. This is the engine's rule. **Owner decision:** add a short grace after a pass, or keep it.
- **End screen names one winner on a tie.** Malik, Théo and Sam all survived 4 rounds; it says "Plus longue survie : Malik". The app's `topOf` does the same. Name them all, or drop the line.
- **Numbers without a unit.** The shelf shows bare "9, 6, 3". The players sheet says "3 pénalités" after one boom, because it counts sips.
- **"puis Malik" repeats the button** "Mot dit, je passe à Malik" during the burn. The spec asks for the line; it adds nothing in that state.
- **Lighting:** the white header crosses the amber wave for about 100 to 150 ms (computed contrast about 1.6:1), and the cup's plus turns brick before the wall does.
- **Spark clipped** by the left screen edge at the start of the fuse.
- **Name size on the bomb** (measured for "Maximilienne"): 60 px at 390, but 55 at 375, 45 at 375 Extreme and 43 at 390 with 12 players in Extreme. Spec says 56.
- **12-player sheet at 375:** the "Reprendre la partie" button is below the fold (776 px of content in 570). Pin it.
- **Resize during a pass:** the outgoing bomb is redrawn cold and unlit for a few frames. The animation itself survives.
- **Reduce Motion boom:** one empty frame with a dark header on brick before the fade. Cross-fade from the bomb.
- **"Terminer la partie ?" sheet:** the secondary button is narrow and left-aligned above a full-width one; it looks unfinished.
- **Wreck reads as a bowl of soup** next to a curled snack. This is taste, but I saw it at full size every time. A more broken, less symmetrical shell would fix it.
- **German prompts are in English.** The source says the app only has FR and EN decks; a content gap, not a design fault.

## Three changes that raise quality most
1. One payer block: equal rows, each with its name, amount and "Gage", plus water per person (P1-2, 3, 4).
2. One 700 ms "same tap" rule for lighting, passing and next round (P1-1).
3. A real exit from the boom into the next round (P1-5).

## Must not be lost
- The name painted on the bomb and the floor in that person's colour: holder known in under a second.
- The pass: old bomb rolls out, new one rolls in, tag and rope trail behind, and the dock changes hands as they cross. It has weight.
- The boom: spark runs to the collar, black cracked frame, hot pieces carrying the letters of the name, then "Boum", the name, the slip. Buttons arrive last and mashing is absorbed.
- Danger in steps: heat, cracks, wall tone. Ticks are visible at both ends without being tiring.
- The prompt as a tag tied to the bomb, and the shelf of bombs at the end.

## Rules check
- **Holder, next, loser and relighter** matched the engine rules in all my rounds, including after removing the loser ("Sam rallume", then Sam starts).
- **The blast time is not given away.** From the source, visuals and ticks use elapsed time over the longest possible fuse. I saw no cue before the boom itself.
- **Every sheet pauses the fuse** (players, back, "puis" line): elapsed time stayed frozen while open, also when opened mid-lighting or mid-pass.
- **Drunk mode at Extreme** passes to the next player with no choice, same as the current app.

## How it was tested
- **Real time, simulated touch:** one 4-round game at 390x844 and one at 375x667 (button, bomb touch, triple tap, 12 taps in the boom, all sheets, table mode, removing the loser, last round, end, replay), plus one 12-player Extreme round. No console error.
- **Simulated clock:** all films (40 to 50 ms per frame), the resize tests and most double-tap gaps.
- **Forced stills:** the 25 variants per screen size.
- I read the source, `BRIEF.md` and the app's fuse and penalty screens. I did not open `NOTES.md`, `STATUS.md` or `04-critique`.

## Not tested
- A real phone, Safari, haptics, sound, and Android performance (61 fps here on a desktop container proves nothing for a mid-range phone).
- Screen readers, large system text, 430x932, landscape, app sent to background.
- Real people, drunk or not, and reading distance at 1 m.
- Random fuse lengths over many rounds: I forced the fuse to keep runs short.

Nothing in the repository was changed.

**Evidence**, all in `/tmp/claude-0/s/706817887012/scratchpad/critic-bomb2/`:
- Films: `fl-light.jpg`, `fl-tick1.jpg`, `fl-tick9.jpg`, `fl-pass.jpg`, `fl-boom.jpg`, `fl-next.jpg` (P1-5), `fl-red.jpg`, `fl-race.jpg`, `fl-rz.jpg`
- Play-throughs: `pl-390.jpg`, `pl-375.jpg`, `pl-375-cup.png` (toast)
- Variants: `v1-390.jpg`, `v2-390.jpg`, `v1-375.jpg`, `v2-375.jpg`
- Payer block: `v-375-xboomlong.png` (P1-2, P1-3), `e-dxgage.png` (drunk), `e-wx-390.png` (wasted, Extreme)
- Scripts: `play.js`, `edge.js`, `edge2.js` (P1-1)
