# Team "secrets": L'Intrus, Les Taupes, Dessine vite (one phone and online)

`index.html?game=intrus|taupes|draw|online&state=...`. Extra: `who=Name`, `timer=0`, `level=extreme`, `word=long`, `wasted=1` or `wasted=Name`, `t=0..1` (paused payoff, `__tl.seek(ms)`), `sim=1` (drawn status bar).
States: intrus open, empty, seen, discuss, vote, caught, wrong, crew, intruder, end. taupes open, mole, discuss, vote, vote2, caught, wrong, crew, moles, end. draw peek, drawing, late, found, timeUp, end. online lobby, wait, resume, word, drawing, look, guess, close, found, reveal, offline, end.

## L'Intrus: a safe per person
Why: the word is locked in, the name is the door you may open, an intruder is a safe with nothing in it.
- Look: finger down, door 190 ms (80 before it starts to turn), up = word wiped from the tree at once, door slams in 110, whole safe jolts 200. A lost touch, blur, a hidden page or a sheet also shuts it. Drunk mode: tap, tap.
- Pass 470 ms: old safe pushed out (240), next one falls (340, starts at 120). Ground and dock change at 250.
- Talk: the lock of the vault is the clock. No timer: a keyhole.
- Caught 900 ms: box comes forward 60 to 260, wheel spins and three blows 210 to 440, door flies at the viewer 430 to 810, title 550, slip 680, buttons 890. Wrong: accused opens at 50, all doors in a wave 200 to 380, the empty one comes forward 420 to 620.
- Layers: body, card, door (front, back, wheel), moth (2). About 60 paths for one safe.

## Les Taupes: a miner's helmet, a garden, a shovel
Why: same rules family, opposite picture: outside, earth, light. The word is what the lamp shows on the wall.
- Look: lamp on, cone 90, disc 170. Up = light cut, no fade. Pass 460: helmet dives, the next one comes out.
- Clock: something pulls a carrot down, a jerk a second. After a vote the talk goes on, so the clock moves to a small carrot in the dock.
- Payoff 950: garden falls 0 to 270, shovel bites and levers 190 to 580, clods from 340, helmets out 410 to 680, paws 540, light 600, words 700, slip 730, buttons 895. Wrong person: a rubber boot in their colour. Paws, helmet, lamp, no face.

## Dessine vite: a pad and a giant pencil
Why: the pencil is the player, the clock and the loser at once.
- Cover shut with the name between two turns. Tap lifts it (230), tap shuts it (170), then the word is wiped. The word is gone when the clock starts.
- The pencil gets shorter by two opposite translations (window and shaft). From 10 s: coral number, cracks, one small shake a second.
- Found 880: tear 48 to 260, to the wall by 480, pin 440 to 590, name 560 to 750, button 720, input 850. Time up 900: the stub grows 0 to 156, bends to 260, snaps, tip at the viewer, slip 640, buttons 850.
- Sheet measured: 349 x 274 at 375 x 667 with 8 players (today about 343 x 195, computed from the code), 224 high with 12, 168 with 12 in drunk mode, 364 x 400 at 390 x 844 with 6.
- Online: one ratio (1.1) on every phone, so the picture is never squashed. 239 x 217 with the keyboard open at 390. Lobby = the code on the pad, one pencil per person, a broken one is offline. Scores = length of the pencils.

## Payer block and end (rules added after critique 3)
- One payer whose name is giant: big slip, "Gage" in the dock. Two or three: named rows with their own button. Four or more: count, number once, name tags, "Gages" opens a sheet with one row each. No-alcohol and water rows stay outside the group.
- When the crew wins at Les Taupes two names are on screen, so the single payer gets a named row.
- With a tall block the safe shrinks and the card moves beside it.
- Exit 140 ms. End: shelf of safes, helmets or pencils, the first open, lit or broken. From 7 players the names of helmets and pencils are on the edge of the shelf.

## To React Native
- One `Svg` per layer in an `Animated.View`. Only transforms and opacity move, except the dash ring of the safe clock (`strokeDashoffset`).
- One shared value per payoff, `interpolate` on the ms above. Door and cover: `perspective` + `rotateY/rotateX`; check `backfaceVisibility` on Android, else swap front and back at 90 degrees.
- Hold: `Gesture.LongPress().minDuration(0)`, `onFinalize` shuts, `AppState` too. Render the word only while held. Screenshots and app switcher are not covered here.
- Ink: one path for the current stroke, finished strokes cached. The split pencil needs `ClipPath`.

## Different from today, to decide
- Look is now a hold, today a tap. Tap stays in drunk mode.
- L'Intrus and Les Taupes have no last round in the engine: "Manche n" has no total and the shelf comes from "Terminer la partie".
- New texts: "puis", "Garde le doigt sur la porte / le casque...", "n personnes", "Gages", "Malik dessine", "n manches". "Les taupes gagnent." no longer lists names, they are on the helmets. German words and forfeits are fixtures.
- Online reply rules, points and other players are simulated. The keyboard is a stand-in.

## Weak
- The intruder's card has more text than the others: someone who sees the screen from afar can tell. The door hides it, not the card.
- "Maximilienne" is about 22 px on the broken pencil at 390, about 13 on boxes and signs with 12 players.
- Online, the end of a turn cuts from the pad to the torn sheet; only the one-phone game shows the tear.
- With 12 players in drunk mode at 375 x 667 the safe is small. The two-word note of Les Taupes is tight at 375.
- Contrast was computed for HTML text only (header, dock, slip); names and titles drawn in SVG were judged by eye.
- At 360 x 640 in German with long words the "Schluck oder eine Aufgabe" row is slightly too tall.
- Not tested: real phones, Safari, haptics, screen readers, frame rate, large system text.
