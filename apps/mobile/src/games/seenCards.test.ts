import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
import { contentFor } from "@crew/games";
import { lastSeen, markSeen, useSeenCards } from "./seenCards";

beforeEach(() => useSeenCards.setState({ at: {} }));

it("remembers a card and a pair of words, not their text", () => {
  markSeen("Qui triche ?", 5);
  markSeen(["Sauna", "Hammam", "Chaleur"], 7);
  expect(lastSeen("Qui triche ?")).toBe(5);
  expect(lastSeen(["Sauna", "Hammam", "Chaleur"])).toBe(7);
  expect(lastSeen("Qui ment ?")).toBe(0);
  expect(JSON.stringify(useSeenCards.getState().at)).not.toContain("triche");
});

it("tells every card of the decks apart", () => {
  const texts: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === "string") texts.push(node);
    else if (node && typeof node === "object") Object.values(node).forEach(walk);
  };
  for (const language of ["fr", "en"] as const) walk(contentFor(language));
  for (const text of new Set(texts)) markSeen(text, 1);
  expect(Object.keys(useSeenCards.getState().at)).toHaveLength(new Set(texts).size);
});
