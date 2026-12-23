import { describe, expect, it } from "vitest";
import type { Crew, LiveParty } from "@/server/crewData";
import { peopleFor } from "./peopleFor";

const crew = { id: "c", members: [{ id: "jade", displayName: "Jade" }, { id: "tom", displayName: "Tom" }] } as unknown as Crew;
const live = {
  members: [
    { userId: "jade", displayName: "Jade", response: "going" },
    { userId: "max", displayName: "Max", response: "going" },
    { userId: "lea", displayName: "Léa", response: "invited" },
  ],
} as unknown as LiveParty;

describe("people for a pot, a game or a place", () => {
  it("is the crew when it is one of mine, whoever came tonight", () => {
    expect(peopleFor([crew], "c", live).map((p) => p.id)).toEqual(["jade", "tom"]);
  });
  it("is who is there when the party has no crew of mine", () => {
    expect(peopleFor([], "hidden", live).map((p) => p.displayName)).toEqual(["Jade", "Max"]);
    expect(peopleFor([crew], undefined, undefined)).toEqual([]);
  });
});
