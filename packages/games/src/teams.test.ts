import { describe, expect, it } from "vitest";
import { seededRandom } from "./random";
import { championOf, drawTeams, makeBracket, nextMatch, setWinner } from "./teams";

const people = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

describe("teams", () => {
  it("puts everyone in one team, sizes at most one apart", () => {
    for (const [n, count] of [[7, 2], [10, 3], [5, 4], [16, 8]] as const) {
      const teams = drawTeams(people(n), count, seededRandom(n));
      expect(teams).toHaveLength(count);
      expect(teams.flat().sort()).toEqual(people(n).sort());
      const sizes = teams.map((t) => t.length);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    }
  });
  it("never makes an empty team", () => {
    expect(drawTeams(people(3), 6, seededRandom(1))).toHaveLength(3);
  });
});

describe("knockout", () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 11, 16])("finds a champion among %i sides in one match less than there are sides", (n) => {
    let bracket = makeBracket(n, seededRandom(n));
    // Nobody meets an empty match: every first-round match has at least one side.
    expect(bracket[0]!.every((m) => m.a !== null)).toBe(true);
    let played = 0;
    for (let next = nextMatch(bracket); next; next = nextMatch(bracket)) {
      bracket = setWinner(bracket, next.round, next.index, bracket[next.round]![next.index]!.a!);
      played++;
    }
    expect(played).toBe(n - 1);
    expect(championOf(bracket)).not.toBeNull();
  });
  it("takes a result back, and what followed from it", () => {
    let bracket = makeBracket(4, seededRandom(9));
    const [first, second] = bracket[0]!;
    bracket = setWinner(bracket, 0, 0, first!.a!);
    bracket = setWinner(bracket, 0, 1, second!.b!);
    bracket = setWinner(bracket, 1, 0, first!.a!);
    expect(championOf(bracket)).toBe(first!.a);
    bracket = setWinner(bracket, 0, 0, first!.b!);
    expect(championOf(bracket)).toBeNull();
    expect(bracket[1]![0]).toMatchObject({ a: first!.b, b: second!.b });
    bracket = setWinner(bracket, 0, 0, first!.b!);
    expect(bracket[1]![0]!.a).toBeNull();
  });
});
