import { useCallback, useEffect, useMemo, useState } from "react";
import { drawForfeit, forfeitSize, mathRandom, penaltyOffer, type ForfeitContent, type PenaltyLine, type PenaltyOffer } from "@crew/games";
import { haptic } from "@/motion/haptics";
import { useGameT, type GameTranslator } from "../i18n";
import { lastSeen, markSeen } from "../seenCards";
import type { TablePlayer } from "../store";

export interface Payer {
  player: TablePlayer;
  offer: PenaltyOffer;
  /** The offer in words: "2 gorgées ou un gage". */
  label: string;
  /** The forfeit drawn for them, once there is one. */
  forfeit: string | null;
  /** What they pay for, when it is not what the others pay for. */
  why?: string;
  /** Take a forfeit instead of the sips or the water. */
  draw: (() => void) | null;
  /** A forfeit nobody can do here ("call someone" at 4 am) is swapped once, not until an easy one comes. */
  swap: (() => void) | null;
}

/** "gorgées ou un gage", for a line where the number is written apart, as big as the hand that shows it. */
export function unitOf(g: GameTranslator, sips: number): string {
  return g.plural("penalty.sipsOrForfeit", sips).replace(/^\S+\s+/, "");
}

/**
 * Who pays what, the same everywhere and never an order to drink (research/games.md §2.0): sips always come
 * with a forfeit, no-alcohol players get the forfeit straight away, players at adaptive level 3 water or a forfeit.
 */
export function usePayers(lines: readonly PenaltyLine[], players: readonly TablePlayer[], wasted: ReadonlySet<string>, forfeits: ForfeitContent): Payer[] {
  const g = useGameT();
  const [drawn, setDrawn] = useState<Record<string, string>>({});
  const [swapped, setSwapped] = useState<ReadonlySet<string>>(new Set());
  const draw = useCallback(
    (line: PenaltyLine) => {
      const text = drawForfeit(forfeits, forfeitSize(line.sips), mathRandom, lastSeen);
      markSeen(text, Date.now());
      setDrawn((d) => ({ ...d, [line.playerId]: text }));
    },
    [forfeits],
  );

  useEffect(() => {
    // Nothing to clear is not a change: it must not draw the scene again.
    setDrawn((now) => (Object.keys(now).length > 0 ? {} : now));
    setSwapped((now) => (now.size > 0 ? new Set() : now));
    // No-alcohol players get their forfeit at once: it is their default, not a second choice.
    for (const line of lines) {
      const player = players.find((p) => p.id === line.playerId);
      if (player?.noAlcohol && !wasted.has(player.id)) draw(line);
    }
    // Only a new set of penalties redraws the forfeits. The same people paying the same twice is a new set.
  }, [lines]);

  return useMemo(
    () =>
      lines.flatMap((line): Payer[] => {
        const player = players.find((p) => p.id === line.playerId);
        if (!player) return [];
        const offer = penaltyOffer({ noAlcohol: player.noAlcohol, wasted: wasted.has(player.id) }, line.sips);
        const forfeit = drawn[player.id] ?? null;
        const act = (then?: () => void) => () => {
          haptic.select();
          draw(line);
          then?.();
        };
        return [
          {
            player,
            offer,
            label: offer.kind === "sips_or_forfeit" ? g.plural("penalty.sipsOrForfeit", offer.sips) : g.t(offer.kind === "water_or_forfeit" ? "penalty.waterOrForfeit" : "penalty.forfeit"),
            forfeit,
            draw: offer.kind !== "forfeit" && !forfeit ? act() : null,
            swap: forfeit && !swapped.has(player.id) ? act(() => setSwapped((s) => new Set(s).add(player.id))) : null,
          },
        ];
      }),
    [lines, players, wasted, drawn, swapped, draw, g],
  );
}
