import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

import { draftToShow } from "./drafts";

const DAY = 24 * 3_600_000;
const saved = (value: string, at: number) => JSON.stringify({ value, at });

describe("the text a form opens with", () => {
  it("is what was typed there in the last days", () => {
    expect(draftToShow("", saved("Samedi chez Tom", 0), DAY)).toBe("Samedi chez Tom");
    expect(draftToShow("", saved("Samedi chez Tom", 0), 4 * DAY)).toBeNull();
    expect(draftToShow("", null, DAY)).toBeNull();
  });
  it("is the name the screen was opened with, not an older draft", () => {
    expect(draftToShow("Anniv de Jade", saved("Samedi chez Tom", 0), DAY)).toBeNull();
  });
});
