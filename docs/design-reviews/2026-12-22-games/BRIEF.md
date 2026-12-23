# Games redesign: brief (gates G0 and G1)

Request: the games are ugly, the bomb first. Redesign them for real: look, motion, feel. Same rules, same features.

## What is wrong today (`00-baseline/*.jpg`, 390 x 844, real app)

| # | Severity | Seen | Effect |
|---|---|---|---|
| 1 | P1 | Every game is the settings screen: header, bordered banner, grey rounded blocks, amber button. The bomb is a 24 px line icon in a disc, the deck is a grey block with a die, the mine is an "x". | Nothing on screen is the game. No fun, no tension. |
| 2 | P1 | The player's name shows up to three times (header line, banner, sentence); the round shows twice. | Reading instead of looking. |
| 3 | P1 | Half the screen is empty, while the thing you play with is 40% of the width. | Cannot be read from across a table. |
| 4 | P1 | The payoff (boom, mine, crash, verdict) is a colour change and a row with a small button. | The best second of each round is flat. |
| 5 | P2 | The round "add a drink" button sits on top of the player banner. | Looks broken. |
| 6 | P2 | Nobody can see who is next, or who sits where. | People ask out loud. |
| 7 | P2 | The wheel's slices do not use each person's own colour. | The app's colour-per-person rule breaks. |

## Who, where

Two to twelve friends round a table at night, one phone passed or left on the table, one hand, noisy, some of them drunk. Read at 1 m, understood in under a second, no reading needed to know whose turn it is.

## Priorities on every game screen, in order

1. The object of the game and its state. 2. Whose turn. 3. The one action now. 4. The prompt or question, if the game has one. 5. Who is next, who is in. 6. Everything else (round, rules, players, add a drink, leave) stays reachable in one tap, quiet.

## Contract that no concept may break

- Header actions stay: back (asks before leaving), players sheet, rules ("?", hidden while a fuse or curve runs), and one-tap "add a drink" on every game except where it would sit under a tap zone.
- Main action in the thumb zone, at least 56 px high (88 px in drunk mode). Every target at least 44 px.
- The bomb never shows its real remaining time: only the "danger felt" (elapsed over the longest possible fuse) may drive what is seen.
- Penalties are never an order to drink: always "N sips or a forfeit", with the forfeit button. No-alcohol players get the forfeit directly.
- Text comes from the seven language files; German and Russian are 30 to 40% longer. Names up to 12 letters, 2 to 12 players.
- Drunk mode (levels 2 and 3): giant targets, no shake, no long sequence. Reduce Motion: fades only, same end state.
- Buildable with react-native-svg, Reanimated and Gesture Handler only: flat vector shapes, transforms, opacity, path progress. No image files, no video, no blur, no new native module.

## Identity to keep

Slate night ground `#1E2624`, surfaces `#28322F` `#2C3734` `#34403C`, text `#F1EEE6`, one scarce accent amber `#F4B33D`, coral `#FF7A66` for danger, blue `#8CCBEA` for water, green `#9BD8A8` for safe. One colour per person: `#F4B33D #9BD8A8 #8CCBEA #F2C6A0 #D6C8F2 #FF9C8A #E8E3D2`. Archivo only; giant numerals at width 62%, weight 900. Sentence case.

Banned: gradients as decoration, glow, neon, glass, blur, halos behind things, emoji, mascots with faces, cards in cards, coloured stripes on the side of cards, small label above a heading, decorative numbering, all caps, endless pulsing.
Drawn objects are welcome: flat vector, two or three hard-edged tones, confident silhouettes, like a good screen print. No clip art, no thin line icons blown up.

## Same content for every concept (French, exact)

- Players: Jade (turn), Malik (next), Inès, Théo (no alcohol), Lou, Sam.
- Bomb "La Mèche", round 1 of 10. Prompt: "Un mot chacun, sans répéter" / "Une chanson qu'on entend à tous les mariages". Buttons: "Allumer la mèche", then "Mot dit, je passe à Malik", then "Manche suivante". Boom: "Boum sur Jade." penalty "3 gorgées ou un gage" with button "Gage".
- Wheel "La Roue": "Lancer la roue", result "La roue a choisi Malik.", "2 gorgées ou un gage".
- Mines "Terrain miné", grid 1 of 3, 5 x 5, 4 mines, two safe tiles open (numbers 1 and 2): "Une case de plus, ou tu t'arrêtes ?", button "Je m'arrête". Boom: "Mine.", "3 gorgées ou un gage", button "Au suivant".
- Deck "Le Grand Paquet", 39 cards left, a dare: "Parle avec l'accent du Sud jusqu'à ton prochain tour." buttons "Refuser" / "Fait".

## Success

- From the picture alone, a stranger names the game and says whose turn it is.
- The object of the game takes at least half of the width; no dead half screen.
- Same number of taps as today, or fewer.
- The payoff can be seen from across the table and plays in under a second before anything can be tapped.
