import { describe, expect, it } from "vitest";
import { crewFigures, isEmptyBoard, rankedBoard, shownRank } from "./board";

const row = (name: string, value: number | null) => ({ name, value });
const board = (rows: ReturnType<typeof row>[], ascending = false) =>
  rankedBoard(rows, (r) => r.value, (v) => v.toFixed(1), ascending).map((r) => `${r.rank} ${r.row.name} ${r.text}`);

describe("the ranking when nobody scored", () => {
  it("is empty when everybody has 0", () => {
    expect(isEmptyBoard([])).toBe(true);
    expect(isEmptyBoard([{ value: 0 }, { value: 0 }])).toBe(true);
    expect(isEmptyBoard([{ value: 2 }, { value: 0 }])).toBe(false);
  });

  it("gives no rank to a 0", () => {
    expect(shownRank({ rank: 2, value: 3 })).toBe(2);
    expect(shownRank({ rank: 4, value: 0 })).toBeNull();
  });
});

describe("a crew's first week", () => {
  const member = (...badges: "boss"[]) => ({ badges });

  it("shows neither nights nor honours before the first night together", () => {
    expect(crewFigures({ allNights: 0, totalNights: 0, honours: [member(), member()] })).toEqual({ nights: false, honours: false });
    expect(crewFigures({ allNights: 1, totalNights: 1, honours: [member()] })).toEqual({ nights: true, honours: true });
  });

  it("keeps the honours of a crew that only plays the bars", () => {
    expect(crewFigures({ allNights: 0, totalNights: 0, honours: [member("boss"), member()] })).toEqual({ nights: false, honours: true });
  });

  it("does not take a filter with no match for a new crew", () => {
    expect(crewFigures({ allNights: 12, totalNights: 0, honours: [member()] }).nights).toBe(true);
  });
});

describe("the small boards of the crew's figures", () => {
  it("needs two people with a figure", () => {
    expect(board([])).toEqual([]);
    expect(board([row("Jade", 3)])).toEqual([]);
    expect(board([row("Jade", 3), row("Léo", 0), row("Malik", null)])).toEqual([]);
    expect(board([row("Jade", 3), row("Léo", 1)])).toEqual(["1 Jade 3.0", "2 Léo 1.0"]);
  });

  it("shares the rank of equal figures and never cuts a tie", () => {
    expect(board([row("Jade", 2), row("Léo", 5), row("Malik", 2), row("Inès", 2), row("Tom", 1)])).toEqual(["1 Léo 5.0", "2 Jade 2.0", "2 Malik 2.0", "2 Inès 2.0"]);
  });

  it("calls equal what reads the same on screen", () => {
    expect(board([row("Jade", 0.333), row("Léo", 0.3333), row("Tom", 1)])).toEqual(["1 Tom 1.0", "2 Léo 0.3", "2 Jade 0.3"]);
  });

  it("says nothing when nobody is ahead", () => {
    expect(board([row("Jade", 1), row("Léo", 1), row("Malik", 1)])).toEqual([]);
  });

  it("puts the lowest first when asked", () => {
    expect(board([row("Jade", 9), row("Léo", 7)], true)).toEqual(["1 Léo 7.0", "2 Jade 9.0"]);
  });
});
