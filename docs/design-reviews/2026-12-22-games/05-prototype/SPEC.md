# Prototype specification: the object, corrected

Base: concept A (`../03-concepts/a/index.html`, look at its PNGs first). Read `../BRIEF.md` (contract, identity, bans, exact French content) and `../04-critique/CRITIQUE-1.md`. The user finds the current games ugly and lifeless and rejects anything grey or colourless: this must be colourful, solid and funny to touch.

## One rule
Each game is one heavy printed object, and the name of the person whose turn it is is painted on it. The ground takes their colour.

## Shell, identical in every game (390 x 844 reference, must also hold at 375 x 667 and 430 x 932)
- Safe areas: nothing drawn that matters above y = 59 on a phone with a Dynamic Island; 34 px free at the bottom.
- Header row, 44 px high, straight on the scene, no boxes: back chevron; game name 17 px bold with the round under it at 15 px; then rules "?", players, cup with a plus. Icons 26 px, strokes 2.5 or filled. While a fuse runs, "?" leaves without moving the others.
- Scene: everything between the header and the dock, full width, no card, no border.
- Dock: full width, darkest tone of the current player's colour (black-green for Jade, and so on). Main action 64 px high, radius 18, amber `#F4B33D`, dark text 20 px bold, with a hard 4 px darker edge under it that disappears on press (the button sinks). A secondary action ("Gage", "Refuser") sits on its left, 64 px, slate. 16 px side margins, 12 px gap, 24 px at least between the object's tap zones and the button.
- Under the button: "puis Malik", 22 px, "puis" in soft cream and the name in Malik's colour. The whole line is a 44 px target that opens the players sheet. No row of dots.
- Drunk mode: main action 96 px, secondary 64 px above or beside it, no shake, no roll, no pulse; one cut to the same end state.
- Penalty: a straight cream paper slip that lands just above the dock, giant dark red number (`#B5382A`), "gorgées ou un gage" beside it. No-alcohol player (Théo): the slip shows the forfeit text only, no number, no sips.
- The scene is the same in the light and the dark theme.

## Colour
- Player ground: a rich mid or deep tone of the person's colour, not the pastel itself behind a pastel band. Name bands have a black outline so that Lou (coral) and Sam (amber) still read.
- Danger ground: frank brick red (`#7A2A22` to `#96352A`), never near-black, never the coral of Lou. Coral, amber and cream are for the shell heat, the spark and the burst.
- Open mine tiles: cream with dark numbers. Closed tiles: earth. Neither is a player colour.
- Text at least 4.5:1, giant type at least 3:1.

## Drawing
Flat vector, black outline of one weight, two or three hard-edged tones, one light from the top left. Remove scuffs, wood grain, most tile marks, the deck's page curl and the shark-tooth heat bands: two or three clean heat shapes instead. One illustration per card type, never per card. No gradient, glow, blur, halo, text shadow, emoji, face, caps, thin clip-art icon.

## Names
"Maximilienne" (12 letters) fits on one line on every object, at 56 px at least on the bomb. Two letters ("Jo") do not become grotesque: cap the size.

## Motion, for all
Transforms, opacity, stroke dash offset and swapped shapes only: it is ported to Reanimated and react-native-svg, on mid-range Android phones too. The touched thing answers first (80 to 120 ms). One thing moves at a time per area. Payoffs overshoot once, routine never bounces. Nothing pulses forever. Input is locked while a payoff lands, under 900 ms. Reduce Motion: fades of 150 ms to the same end state. Interruptible: a second tap never breaks the scene.

## Deliverable rules
One self-contained HTML file (inline SVG, CSS, JS, fonts as base64 subsets of `apps/mobile/assets/fonts/Archivo-*.ttf`, French characters included), no network, touch first, fills a real iPhone screen in Safari without scroll or zoom (`100dvh`, `env(safe-area-inset-*)`, `touch-action`). On a computer it is shown in a 390 x 844 frame. Geometry comes from functions with parameters (size, name, colour, state), commented with their numbers, because someone will port them. No em dash in texts.
URL parameters to force a state for captures: `?state=…&players=2|6|12&name=Maximilienne&level=normal|extreme&drunk=1&reduce=1&lang=de&t=0.7` and `&still=1` to freeze on the end state.

## Added after critique 2, for every game
- The dock tells the truth at every instant: its colour, its label and the "puis" line change at the moment the object changes hands, not on the tap. In a payoff it stays on the person concerned. The line names who really plays next by the rules of the engine ("Jade rallume" after a boom), never a guess.
- Buttons of a payoff appear only when the verdict and the slip have landed. A touch that began before that is ignored.
- Any sheet opened while time runs pauses the game.
- What breaks keeps its state: a hot shell breaks into hot pieces. Every piece leaves the centre, one or two come towards the viewer, and one clean wreck remains. The verdict is never repeated by the wreck.
- Paper slip: lands from scale 1.06, never wider than the screen.
- Waiting is alive at 1 m: ticks of 3%, loose parts that swing with a delay, steps of danger that are seen. Still no endless pulsing when nothing is at stake.
- A resize never wipes a running animation.
- An SVG that changes at each frame is cropped to its own box and stepped at 15 to 20 Hz where the eye does not see it.

## Payer block, one for every game (added after critique 3)
Money time is the moment people argue about, so it is the same everywhere: who, how much, sips or forfeit, for each person.
- **One row per payer**, in this order: name on a tag in their colour, giant number, "gorgées ou un gage", own "Gage" button (44 px high at least, 64 in drunk mode). The name comes before the number. It is left out only when the scene already writes it giant ("Boum sur Jade.").
- **"Gage" acts on that row only.** The number and "gorgées ou un gage" are replaced by that person's forfeit text, in full, at 17 px at least (20 in drunk mode); the button leaves. The others keep their numbers.
- **No-alcohol player**: the forfeit text straight away, no number, no button. **Player marked wasted**: a glass of water drawn in blue and "Un verre d'eau ou un gage" (use the app's own wording), with the button, never a number of sips.
- **One payer**: the big slip. Its "Gage" may stay in the dock only while the dock is still on that person. **Two or three**: a slip with that many rows. **Four or more**: if all owe the same, "Tout le monde" or the count of people, the number once, their names on small tags, and one button "Gages" that opens a sheet with one row each; if amounts differ, the slip lists the rows and scrolls, first rows visible, button always visible.
- **The payoff stays on the person who pays.** Ground, dock and giant name do not go to the next player while a penalty is on screen. No extra tap for that: the main button names the next person and does two things at once ("Malik pioche" clears the slip, changes the ground and draws). Only where the next move is on the board itself (a mine tile) may a button "À Malik" be added.
- **Every end of a round that leaves a penalty shows the block**, the last grid and the last card included, then the way on.
- **A penalty that comes from elsewhere** (a broken rule in the middle of a card) lands at once as a slip over the scene, and leaves on a tap.
- Leaving: slip, verdict and wreck leave in 120 to 160 ms, never in one frame.

## End of a game, one for every game
- The last round's button says "Fin de la partie", then the shelf of `bomb/index.html?state=end`: one object per player, their name on it, sized by what they took, the biggest still hot, broken or open. Each game puts its own object on the shelf (a mine, a card, a slice). Title, one line of record, "Rejouer". 2 to 12 players at 375 x 667 without scroll.
- Never loop back to the start: the count in the header and the rules of the engine agree with the screen.

## Crowded table and drunk table
- With 8 players or more nobody becomes an initial: write the name along the radius, or shrink the object, but a person must be able to follow their own name.
- Text people read aloud never goes under 20 px at 390 px wide, 18 at 375 (22 and 20 in drunk mode). If names must be picked after reading, do it in two steps: the card at full size, then the names.
- `touch-action: none` on anything that is dragged.

## Added after critique 4, for every game
- **Same tap**: when a tap puts a new button under the same finger, the new button ignores touches for 700 ms, in every mode, never less in drunk mode (the engine's own rule for one tap).
- **A result waits for its object**: when an outcome falls while an object is travelling (the bomb being passed), the travel ends first, then the outcome plays, at most 380 ms later. The rule does not change, people just see who had it.
- **People keep their place**: a grid of names is always in table order. The person who cannot be picked keeps an empty outlined cell, so nobody else moves.
- A state is per person (no alcohol, wasted), never one flag for the table.
- A message (drink added, undo) goes over the header, never over the object.
- Coming back from a pause never hides what people have to read.
- The "puis" line is hidden, its place kept, when the button already names the same person.
- Records name everyone who ties, up to three people; beyond that the line is left out. A number on a shelf has its unit once, in the title or the line above.
