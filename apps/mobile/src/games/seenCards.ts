import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { WordPair } from "@crew/games";

type Card = string | WordPair;

/** When each card last came up on this phone, by a short hash of its text: every new game starts with the others. */
export const useSeenCards = create<{ at: Record<string, number> }>()(
  persist(() => ({ at: {} as Record<string, number> }), { name: "seen-cards-v1", storage: createJSONStorage(() => AsyncStorage) }),
);

/** FNV-1a: two of a few hundred cards sharing one only makes the second wait its turn. */
function keyOf(card: Card): string {
  let hash = 0x811c9dc5;
  for (const char of typeof card === "string" ? card : card.join("/")) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193);
  return (hash >>> 0).toString(36);
}

export const lastSeen = (card: Card): number => useSeenCards.getState().at[keyOf(card)] ?? 0;

export function markSeen(card: Card, at: number): void {
  if (lastSeen(card) !== at) useSeenCards.setState((s) => ({ at: { ...s.at, [keyOf(card)]: at } }));
}

/** The card on the table. `at` is the start of the game, so its cards come back in another order next time. */
export function useSeenCard(card: Card | null | undefined, at: number): void {
  useEffect(() => {
    if (card) markSeen(card, at);
  }, [card, at]);
}
