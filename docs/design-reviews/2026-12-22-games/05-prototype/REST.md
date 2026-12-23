# The other eleven games: brief for the three teams

The user has seen the bomb and likes the direction: "now do the other games too". Same world, same shell, same quality as the bomb. Binding: `SPEC.md` (all of it, the last section included) and `../BRIEF.md`. Lessons: `../04-critique/CRITIQUE-1.md`, `CRITIQUE-2-bomb.md`.

## What to look at first
- `bomb/shots/*.png` and `trio/sheet-*.png`: the style to match (outline weight, tones, name bands, paper slip, dock, header). You may read `bomb/index.html` and `trio/index.html` and copy their shell and helper functions into your file; never modify them (their authors are still working on them).
- For each of your games: its engine in `/home/user/soiree-crew/packages/games/src/games/`, its screen in `/home/user/soiree-crew/apps/mobile/src/games/play/`, its texts in `/home/user/soiree-crew/apps/mobile/src/games/i18n/fr.ts` (and `de.ts` for the longest). Every phase, button and rule of today's screen must have its place. Nobody loses a feature.

## The question for each game
What is the one heavy, funny object that IS this game, that carries the name of the person concerned, and that does something spectacular at the payoff? The ideas given to you are starting points: find better if you can. Two games may not share the same object, and nobody else may use the bomb, the wheel, the mine or the patterned deck.

## Deliver, per team, in your own folder
- `index.html`, self-contained (inline `../fonts.css`), all your games, a discreet switch between them (thin bar at the top, `?bar=0` hides it), `?game=…&state=…&players=…&name=…&drunk=1&reduce=1&lang=de&wasted=1&still=1`. You can tap through a whole round of each game with believable sample content from the repository; the rules may be simplified, the transitions and the payoff may not: they are really animated.
- `shots/` one PNG per state at 390 x 844, `sheet-<game>.png` per game, `film-<game>.png` a strip of 8 frames of its payoff, plus 375 x 667, 12 players (or the game's maximum), "Maximilienne", German, drunk mode, no-alcohol player where it changes the screen.
- `NOTES.md`, 60 lines at most: per game the object and why, timings, moving parts, how it maps to react-native-svg and Reanimated, what is weak.

Look at every picture at full size and correct at least three times. Several teams share this computer (4 cores): one browser at a time, each command under a minute, stop what you start. No commit, no push, no other file of the repository, no other agent.
