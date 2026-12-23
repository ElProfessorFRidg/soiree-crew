# Status

- **Subject**: the crew becomes something you add, not the way in.
- **Mode**: standard. The owner said to go on after the prototype (22 December, "continue").
- **Baseline**: `main` at c447729; work branch on top of PR #60 at f14ac94.
- **Deployed**: nothing. The server in production does not have migrations 053 and 054.

| Gate | State | Proof |
|---|---|---|
| G0 baseline | Passed | `00-baseline/`, `01-audit/AUDIT.md` |
| G1 architecture | Passed | `02-architecture/SYSTEM.md` |
| G2 three concepts | Passed | `03-concepts/`, `04-critique/ROUND-1.md` |
| G3 prototype | **81 / 100, under the 85 asked** | `04-critique/ROUND-2.md` |
| G4 implementation | Partial, see below | `06-implementation/` |

## Why code was written with G3 under its mark

What is built does not depend on what the critic scored: repairs (SOS, lost drinks, hidden invitation) and parties without a crew, on the screens that already exist. The parts the prototype was drawn for, the Potes tab and the new first screen, are not built.

## Built

SOS that names who it reaches; drinks kept when logged early or sent late; the invitation on the first screen; where the party is; a party without a crew by QR code, link or typed code; "Garder ce groupe"; an arrival without crew steps; CI captures aimed at what changed.

## Not built

Potes tab, new first screen, boards by presence, friends invited by name, what friends see of a drink outside a party, one map.

## Not tested

- A real iPhone or Android phone, VoiceOver, push notifications, the camera scanning a real QR code, the real position sensor.
- Real people.
