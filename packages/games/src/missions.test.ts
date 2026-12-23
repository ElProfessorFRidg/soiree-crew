import { describe, expect, it } from "vitest";
import { dealMissions, huntersLeft, mendRing, mostHits, otherMission, takeOut, type MissionPlayer } from "./missions";
import { seededRandom } from "./random";

const people = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

/** Follows the ring from one player: it must pass through everyone still in, once. */
function ring(players: readonly MissionPlayer[]): string[] {
  const alive = huntersLeft(players);
  const seen: string[] = [];
  for (let at = alive[0]; at && !seen.includes(at.userId); at = alive.find((p) => p.userId === at!.targetId)) seen.push(at.userId);
  return seen;
}

describe("missions", () => {
  it.each([3, 4, 9, 40])("deals one ring to %i players, each with a mission of their own", (n) => {
    const players = dealMissions(people(n), seededRandom(n));
    expect(ring(players)).toHaveLength(n);
    expect(players.every((p) => p.targetId !== p.userId)).toBe(true);
    expect(new Set(players.map((p) => p.mission)).size).toBe(n);
  });

  it("passes the target and the mission on, and counts the hit only when the hunter did it", () => {
    let players = dealMissions(people(5), seededRandom(1));
    const hunter = players[0]!;
    const target = players.find((p) => p.userId === hunter.targetId)!;
    players = takeOut(players, target.userId, 10, hunter.userId);
    expect(players.find((p) => p.userId === hunter.userId)).toMatchObject({ targetId: target.targetId, mission: target.mission, hits: 1 });
    expect(players.find((p) => p.userId === target.userId)).toMatchObject({ outAt: 10, outBy: hunter.userId, targetId: null });
    expect(ring(players)).toHaveLength(4);
    // Someone going home is nobody's hit.
    const leaver = huntersLeft(players).find((p) => p.userId !== hunter.userId)!;
    players = takeOut(players, leaver.userId, 20, null);
    expect(players.reduce((sum, p) => sum + p.hits, 0)).toBe(1);
    expect(ring(players)).toHaveLength(3);
  });

  it("closes the ring again around accounts that are gone", () => {
    const dealt = dealMissions(people(7), seededRandom(8));
    for (const holes of [["p1"], ["p1", "p4"], ["p0", "p2", "p5"]]) {
      const mended = mendRing(dealt.filter((p) => !holes.includes(p.userId)));
      expect(ring(mended)).toHaveLength(7 - holes.length);
      expect(mended.every((p) => p.targetId !== p.userId)).toBe(true);
    }
    expect(mendRing(dealt)).toEqual(dealt);
  });

  it("ends with one player hunting nobody", () => {
    let players = dealMissions(people(6), seededRandom(4));
    while (huntersLeft(players).length > 1) {
      const hunter = huntersLeft(players)[0]!;
      players = takeOut(players, hunter.targetId!, 1, hunter.userId);
    }
    const [last] = huntersLeft(players);
    expect(last).toMatchObject({ hits: 5, targetId: null, mission: null });
  });

  it("swaps for a mission nobody has", () => {
    const players = dealMissions(people(8), seededRandom(2));
    const other = otherMission(players, players[0]!.mission, seededRandom(3));
    expect(players.some((p) => p.mission === other)).toBe(false);
  });

  it("names a winner of a stopped round only when one is ahead", () => {
    const [a, b, c] = dealMissions(people(3), seededRandom(5));
    expect(mostHits([a!, b!, c!])).toBeNull();
    expect(mostHits([{ ...a!, hits: 2 }, { ...b!, hits: 1 }, c!])).toBe(a!.userId);
    expect(mostHits([{ ...a!, hits: 1 }, { ...b!, hits: 1 }, c!])).toBeNull();
  });
});
