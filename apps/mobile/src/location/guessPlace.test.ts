import { describe, expect, it } from "vitest";
import { guessPlace } from "./guessPlace";

const at = (lat: number, lng: number, accuracy: number | null = 15) => ({ lat, lng, accuracy });
const HOME = { lat: 48.86, lng: 2.37 };
const zinc = { id: "zinc", name: "Le Zinc", lat: 48.865, lng: 2.375 };
/** 40 m or so north of the Zinc. */
const odette = { id: "odette", name: "Chez Odette", lat: 48.86536, lng: 2.375 };

describe("where am I", () => {
  it("knows home", () => {
    expect(guessPlace(at(48.8601, 2.3701), [HOME], [zinc]).guess).toEqual({ kind: "me" });
  });

  it("knows one of the crew's bars, even for someone whose home is unknown", () => {
    expect(guessPlace(at(48.8651, 2.3751), [], [zinc]).guess).toEqual({ kind: "venue", venueId: "zinc", name: "Le Zinc" });
  });

  it("offers two neighbouring bars, nearest first, without choosing", () => {
    const reading = guessPlace(at(48.86505, 2.375), [HOME], [odette, zinc]);
    expect(reading.guess).toBeNull();
    expect(reading.near.map((p) => (p.kind === "venue" ? p.name : p.kind))).toEqual(["Le Zinc", "Chez Odette"]);
  });

  it("does not choose for someone living above a bar", () => {
    const reading = guessPlace(at(48.865, 2.375), [{ lat: 48.86502, lng: 2.37502 }], [zinc]);
    expect(reading.guess).toBeNull();
    expect(reading.near).toHaveLength(2);
  });

  it("supposes someone's place when neither home nor a known bar is near", () => {
    expect(guessPlace(at(48.9, 2.3), [HOME], [zinc])).toEqual({ near: [], guess: { kind: "friend" } });
  });

  it("supposes nothing when home is unknown, the position is missing or it is too vague", () => {
    const nothing = { near: [], guess: null };
    expect(guessPlace(at(48.9, 2.3), [], [zinc])).toEqual(nothing);
    expect(guessPlace(null, [HOME], [zinc])).toEqual(nothing);
    expect(guessPlace(at(48.86, 2.37, null), [HOME], [zinc])).toEqual(nothing);
    expect(guessPlace(at(48.86, 2.37, 900), [HOME], [zinc])).toEqual(nothing);
  });
});
