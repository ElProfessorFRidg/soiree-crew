# Concept B: the table
**Intention.** The screen is a table seen from above. Friends sit round its edge, drawn from the top (hair, hats, arms, hands, no faces), each in tones of their own colour. One rule everywhere: **the near seat is the person concerned**. They are big, their name is on their back, and their hands are on the object. The next person leans in with open hands; everyone else is a tone darker with folded hands.
**Weighed and dropped.** (Only the rim names were rendered.) Full ring with equal people (nobody leads), arc at the top (breaks above 7), horseshoe with the button inside (object too small), names engraved on the rim (sideways, they collided).
**Each game has its own table.** Bomb: round, amber, turning coral with the danger felt. Wheel: the table top is the wheel. Mines: square lawn. Deck: long blue table.

**Contract.** Header: back, title and round, add a drink, players, rules; drink and rules hide while the fuse runs. Top band: the game's voice (prompt, then verdict). Centre: the object, 53% (bomb) to 75% (wheel, card) of the width. Near seat: whose turn, then the penalty note taped to their back with "Gage". Bottom: main action, 64 px (88 px in drunk mode, the near seat moves up 24 px).
**Fuse.** Its full length is the longest possible fuse, the spark sits at the danger felt, so the bomb can blow long before the spark arrives. It never tells the real time.

**Light (700 ms).** Match strikes the rope end 160, flame pops 120, spark starts to run, near hands close on the bomb 220, header buttons fade 200.
**Pass (560 ms).** Throw 240: the bomb crosses to the next hands, scale 1 to 1.18 to 1, its shadow drifting away (height, seen from above). Then the table turns one seat 320, ease-out, and the catcher becomes the near seat. The turn changes on the tap; the next tap is accepted from the catch.
**Boom (900 ms, then taps open).** Hold 80, three burst layers 0 to 1 in 220 staggered by 40, people thrown back 12 px 160, word lands 180, hair and soot swap 0, note slapped on 160.
**Wheel.** The whole table turns with everyone on it (one rotating view) and stops with the chosen one near; the slice pushes out into an arrow 180. **Drunk mode and Reduce Motion:** no throw, turn or shake; 200 ms fades to the same end states.

**2 to 12 players.** Seats are equal steps along the table's outline, the near seat keeps at least 53 degrees each side. People scale .82 (up to 6), .72 (8), .55 (9 and more). With 2, face to face. Open `index.html?players=2` or `?players=12`; renders in `sheet-2-players.png` and `sheet-12-players.png`.

**Known trade-offs.** Hair and hats are dealt by seat and will not look like the person. Screen order matches the room only if players are entered in seating order. Seven colours for twelve people: the last five are darker tones. With 9 or more, 12-letter names touch their neighbours and side names sit on the rim. The big near seat costs about 150 px of height.
**Not drawn.** The "phone on the table" switch (proposed in the rules sheet), choosing who to pass to (tap a person), the no-alcohol note (forfeit text in place of the number), long German and Russian prompts.
