# Concept C: the poster

Intention: the whole screen is the game. Flat full-bleed fields, one giant drawn object, the turn in condensed 900 up to 214 px. No panels, no banner.

Contract: header = quiet glyphs on the field (back, game + round, add a drink, players, rules; rules hidden while burning).
Whose turn = giant name on top. Next and who is in = one line under it ("puis Malik, ..."), the players glyph for the full list.
Action = the bottom field itself (106 px, edge to edge); two actions split it on a slant (Gage / next, Refuser / Fait).
Prompt and penalty are set straight on the ground. No-alcohol player: the penalty line becomes the forfeit text itself.

Motion (only transforms, opacity, path progress):
- Light (600 ms): button press 80; spark pops on the free end 180; bomb squashes and settles 340. The fuse then burns round the phone and the flood rises with "danger felt" only.
- Pass (320 ms): bomb slides out left 140, name wipes to the next one 180, button relabels; flood and fuse never pause. Drunk / Reduce Motion: 200 ms cross-fade.
- Boom (850 ms, no taps until done): bomb inflates 90; white frame 60; shards open from the centre 220; "Boum" slams 1.6x to 1x 200; penalty field rises 280. Reduce Motion: 250 ms fade to the same end state.
- Also: wheel spins 2600 ms then the name stamps 200; mine tiles are thrown 350; card flips and grows to full bleed 420 (skipped in drunk mode, no shake ever).

2 players: next line reads "puis Malik"; wheel has two half discs. 12 players: line shows "puis Malik, Inès, Théo et 8 autres"; wheel 30° slices, neighbours get radial names, only the winner is large.
Long names and DE/RU: every giant word fits to width (12 letters drops to about 100 px); prompts wrap to 3 lines and the object shifts down; split button labels may need 2 lines.

Trade-offs: the name can outshout the object (brief puts object first); wheel and bomb are cropped by the action field, so some wheel names are hidden at rest;
the edge fuse must respect notches and rounded corners (needs safe-area path per device); the "?" hides while burning but the other glyphs stay;
greyscale only: coral flood, amber action and person colours are still to be tuned for contrast; at 12 players the line alone does not show seating.
