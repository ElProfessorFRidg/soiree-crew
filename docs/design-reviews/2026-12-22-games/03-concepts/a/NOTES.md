# Concept A: the object
Intention: each game is one heavy printed object. The turn is not a banner: the player's name is painted on the object, and the table under it takes their colour. Coral means danger, amber is the main action.
Arrangements considered and dropped before drawing: bomb cropped like a planet (lost its silhouette), table seen from above with seats around it (small bomb), black bomb on slate without a belt (name unreadable), wheel cropped to one slice (nobody else visible).
## Where the contract lives
- Header, 44 px targets: back, name and round, rules (leftmost, so hiding it leaves no hole), players, add a drink. Nothing floats, so nothing covers a name.
- Turn: belt of the bomb, sign on the field, band on the card back, title of the card. Wheel: the chosen slice lifts out and the plinth takes its colour.
- Prompt: tag tied to the bomb, front cut of the soil, face of the card. Penalty: on the broken shell, the soil or the plinth, with "Gage" beside the main action.
- Main action: 62 px at y 698 (88 px in drunk mode, growing upwards). Seat rail at the bottom edge: current ringed, next named. Tap it for the players sheet.
- Danger felt drives fuse length, heat steps and swelling (1 to 1.16). Frame shown: about 64%. Real time left is never drawn.
## Motion (proposed, not prototyped)
- Light, 420 ms: button sinks 80, fuse end catches 120, wall wipes from slate towards coral 220. The fuse then burns by path progress.
- Pass, 380 ms: bomb rolls off right with a half turn 180, the next one rolls in from the left with its name and table colour 200, lands with a 4 px squash. Input is locked until it lands.
- Boom, 720 ms: hold 60, cream flash shape 80, shards fly 260 ease-out, "Boum" lands at scale 1.15 to 1 in 140, penalty rises 180. Buttons unlock at 720.
- Reduce Motion: 150 ms fades to the same end state. Drunk mode: no swelling pulse, no shake, boom cut to 300 ms.
## Scale
- 2 players: rail of 2, wheel alternates the two names over 6 slices. 12 players: 30 degree slices with names along the radius; rail discs 24 px, next name dropped above 9.
- 12-letter name: measured, "Maximilienne" fits the belt at 59 px instead of 132. Long German button: 342 px at 20 px, so it needs 18 px or two lines.
## Known trade-offs
- Text contrast is at least 5.3:1; "Défi" is 4.0:1, giant type only. The wheel plinth hides the bottom slice's name (Lou). Sam's colour is also the button amber.
- Bomb shards reuse the bomb drawing through clip paths: test the frame rate on a low-end Android. Mines rows are drawn in perspective, so hit areas must follow the drawn tiles.
- Deck shows 40 cards before the draw and 39 after, as the app does today.
