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
