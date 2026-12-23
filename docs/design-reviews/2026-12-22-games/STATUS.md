# Status

- Scope: the 15 games and the online drawing game, `apps/mobile/src/games`. Rules engines (`packages/games`) are not touched.
- Mode: standard. Start: branch `claude/great-newton-1s12wp` at `cea6ded`.
- Baseline: web build of the real app in Chromium, 390 x 844, dark, 41 states. Not a real phone.
- G0, G1: `BRIEF.md`, `00-baseline/`.
- G2: running, three concepts from three agents that do not see each other.
- Agents: the named `ui-*` agents are not loaded in a session that is already open, so general-purpose agents play the same roles from the same role files. Concepts A and B run on the session's model, C on the smaller one, as the method asks.
- Change of method, 2026-12-22: the user rejected black and white pictures. Concepts are now delivered and judged in full colour, all three alike. Concept C: `03-concepts/c/colour.html`, `sheet-colour.png`.
- G2 passed, 2026-12-22: three concepts with three different structures, all in colour (`03-concepts/{a,b,c}`). The named `ui-*` agents became available after the concepts were done; the critic, the prototyper and the later roles use them.
- Blind critique: the three are shown as K, M and R, from a folder without notes. Key: K = b, M = c, R = a.
- Blind critique 1 done (`04-critique/CRITIQUE-1.md`): a = 80, c = 75, b = 65. Base is a, with six elements from the others. Below the gate of 85, so corrected first (`05-prototype/SPEC.md`).
- G3 in progress: two animated prototypes, the bomb, then wheel, mines and deck. Role `ui-prototyper`, run on the session's model rather than the smaller one the method names: drawing quality matters most here and the user asked for the strongest model on this redesign.
- Bomb prototype, first version: `05-prototype/bomb/`. Cold critique 2 (`04-critique/CRITIQUE-2-bomb.md`): 75, five P1. Second version asked from the same agent. A private playable page was given to the user.
- The user likes the bomb and asked for the other games ("il faut encore en ajouter plusieurs", 2026-12-22). Three teams started on the eleven remaining games: `05-prototype/REST.md`, folders `nerve`, `votes`, `secrets`.

## 2026-12-22, evening
- Trio (wheel, mines, deck) v1 finished and looked at on the sheets by the coordinator; private playable page created (slug 3442e7a3-e72c-4260-8fa6-e348ca213e6d). Cold critique running. Known gap: nobody owns the shared end screen yet.
- Game screens must set `statusBarStyle: "light"` when scenes become identical in both themes (root navigator now follows the app theme, commit 801fe84).
- Bomb v2 finished, played by the coordinator by simulated touch (no error, no network, no scroll), private page updated at the same address (version 1797980462-22c5). Cold critique 3 asked from a critic who has not seen the earlier ones. End screen idea of the bomb (a shelf of objects sized by penalties) is the candidate for the shared end screen: each game puts its own object on the shelf.
- Clock fix (801fe84) and Apple map are live by OTA over 0.2.89; CI green.
- Cold critique of the trio (`04-critique/CRITIQUE-3-trio.md`): 74 (wheel 82, mines 70, deck 69), two P0, nine P1. The drawing holds, the moment people pay does not. Gate not passed. Shared rules added at the end of `05-prototype/SPEC.md` (payer block, end of game, crowded table) and sent to the four teams. Second version of the trio asked from the same agent.
- To check in the bomb when it goes to the app: the same payer block (extreme level has two payers), and the water version.
- Cold critique of bomb v2 (`04-critique/CRITIQUE-4-bomb-v2.md`): 79, no P0, five local P1 (double tap in drunk mode, payer block with two payers, water per person, exit of the boom in one frame). Version 3 asked; then the same critic checks its own list, and a fresh pair of eyes gives the gate score.
- Decision, boom just after a pass: the engine's rule stays (the receiver pays), the screen lets the bomb arrive first.

## 2026-12-23, the bomb goes into the app
- Gate G3 for bomb v3 (`04-critique/CRITIQUE-8-bomb-v3.md`): 89, no P0, one new P1 (a second tap on the cup lands on the toast's undo), fixed in the port: in a scene the toast takes the place of the title, clear of the cup.
- Port: `apps/mobile/src/games/scene/` (shared by the scenes to come: header, dock, slip, lock, colours, measured type) and `scene/bomb/` (geometry, layout and movements are pure and tested; the drawings are static, only views move). `GameShell` has a `scene` mode: a game that paints its whole screen keeps the shell's sheets, leave question, Android back, keep-awake and toasts.
- Shared with the games not redrawn yet: `ui/gameEnd.tsx` (results, record, picture to share) and `ui/penalties.ts` (who pays what). Same rules, two looks.
- Checked in Chromium with a stopped clock: 390 x 844, 375 x 667, 844 x 390, 820 x 1180; normal and extreme; 2 to 16 players; drunk mode, Reduce Motion, light theme; French, German, Russian. Not on a real phone.
- Next: wheel, mines, deck, the same way.
- Independent review of the port (`ui-critic`, on the real web build): ship after fixes, no P0, six P1, five P2. All eleven fixed, then ten replayed by the builder with a stopped clock: toast clear of the way home and readable in the light theme, slip buttons under the scene's lock, pass accepted at the first live tap after a pause, a reopened game starts cold, still spark, readable names after a forfeit, collar and bowl off the name, cup set apart, big stacked "leave" question. The eleventh, a possible stall of the blast on an iPhone, is reduced (burst drawn ahead, sprites a third of the size, clock started once drawn) but only a real phone can tell.
- Not reviewed a second time after the fixes.
