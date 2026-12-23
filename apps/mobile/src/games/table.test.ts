import { avatarColor } from "@crew/design-tokens";
import { describe, expect, it } from "vitest";
import type { TablePlayer } from "./store";
import { freshPlayer, guestId, pickSeat, seatsFor, seatTable, waitingAfter, type Seat, type TableNight } from "./table";

const crew = ["ana", "bob", "chloe", "driss"].map((id) => ({ id, name: id }));
const seat = (id: string, over: Partial<Seat> = {}): Seat => ({ id, name: id, driver: false, home: false, ...over });
const state = (table: TablePlayer[] = [], night: TableNight | null = null, guests: string[] = []) => ({ table, night, guests });
const names = (s: { table: TablePlayer[] }) => s.table.map((p) => p.name);
const FRIDAY = "2026-12-18";
const TUESDAY = "2026-12-22";

describe("who sits at the table (O-49, QOL-02)", () => {
  it("starts from the crew the first time, from those who are there during a party", () => {
    expect(names(seatTable(state(), { key: TUESDAY, there: [], crew }))).toEqual(["ana", "bob", "chloe", "driss"]);
    expect(names(seatTable(state(), { key: TUESDAY, there: [seat("ana"), seat("bob"), seat("driss")], crew }))).toEqual(["ana", "bob", "driss"]);
  });

  it("gives the driver a game without alcohol, for that evening only, unless they chose", () => {
    const tonight = { key: FRIDAY, there: [seat("ana"), seat("driss", { driver: true })], crew };
    const friday = seatTable(state(), tonight);
    expect(friday.table.map((p) => p.noAlcohol)).toEqual([false, true]);
    const chose = { ...friday, night: { key: FRIDAY, touched: true }, table: friday.table.map((p) => ({ ...p, noAlcohol: false, auto: false })) };
    expect(seatTable(chose, tonight).table.map((p) => p.noAlcohol)).toEqual([false, false]);
    const tuesday = seatTable(friday, { key: TUESDAY, there: [seat("ana"), seat("driss")], crew });
    expect(tuesday.table.map((p) => p.noAlcohol)).toEqual([false, false]);
  });

  it("keeps someone who never drinks without alcohol from one evening to the next", () => {
    const table = [{ ...freshPlayer("ana", "ana", true), noAlcohol: true, auto: false }, freshPlayer("bob", "bob", true)];
    expect(seatTable(state(table, { key: FRIDAY, touched: true }), { key: TUESDAY, there: [], crew }).table[0]!.noAlcohol).toBe(true);
  });

  it("does not bring back last week's guests, but offers them", () => {
    const table = [freshPlayer("ana", "ana", true), freshPlayer("bob", "bob", true), freshPlayer("x1", "Léo", false)];
    const next = seatTable(state(table, { key: FRIDAY, touched: true }, ["Inès", "Léo"]), { key: TUESDAY, there: [], crew });
    expect(names(next)).toEqual(["ana", "bob"]);
    expect(next.guests).toEqual(["Léo", "Inès"]);
  });

  it("lets latecomers in until the table is arranged by hand, then leaves it alone", () => {
    const early = seatTable(state(), { key: TUESDAY, there: [seat("ana"), seat("bob")], crew });
    const late = { key: TUESDAY, there: [seat("ana"), seat("bob"), seat("chloe")], crew };
    expect(names(seatTable(early, late))).toEqual(["ana", "bob", "chloe"]);
    const arranged = { ...early, night: { key: TUESDAY, touched: true } };
    expect(seatTable(arranged, late)).toBe(arranged);
  });

  it("frees the place of someone who went home, unless they were added by hand", () => {
    const table = [freshPlayer("ana", "ana", true), freshPlayer("bob", "bob", true), { ...freshPlayer("driss", "driss", true), added: true }];
    const there = [seat("ana"), seat("bob", { home: true }), seat("driss", { home: true })];
    expect(names(seatTable(state(table, { key: TUESDAY, touched: true }), { key: TUESDAY, there, crew }))).toEqual(["ana", "driss"]);
  });

  it("changes nothing when nothing changed", () => {
    const tonight = { key: TUESDAY, there: [seat("ana"), seat("bob", { driver: true })], crew };
    const once = seatTable(state(), tonight);
    expect(seatTable(once, tonight)).toBe(once);
  });
});

describe("more people than seats", () => {
  const table = ["ana", "bob", "chloe", "driss"].map((id) => freshPlayer(id, id, true));
  const ids = (players: readonly TablePlayer[]) => players.map((p) => p.id);

  it("seats those picked, then the others in order, and everyone when there is room", () => {
    expect(ids(seatsFor(table, 2))).toEqual(["ana", "bob"]);
    expect(ids(seatsFor(table, 2, ["driss"]))).toEqual(["driss", "ana"]);
    expect(ids(seatsFor(table, 2, ["gone", "chloe", "bob"]))).toEqual(["chloe", "bob"]);
    expect(ids(seatsFor(table, 12, ["driss"]))).toEqual(["ana", "bob", "chloe", "driss"]);
  });

  it("gives the seat of whoever was picked first to the one tapped", () => {
    expect(pickSeat(["ana", "bob"], "driss")).toEqual(["bob", "driss"]);
    expect(pickSeat(["ana", "bob"], "ana")).toEqual(["ana", "bob"]);
  });

  it("turns a duel around the table: the winner stays, the longest wait comes in", () => {
    let last: { players: TablePlayer[]; waiting: string[] } | null = null;
    const play = (...seats: string[]) => {
      const players = seatsFor(table, 2, seats);
      last = { players, waiting: waitingAfter(table, players, last) };
      return last.waiting;
    };
    expect(play()).toEqual(["chloe", "driss"]);
    // Ana beat Bob: Chloe is next, then Driss, then Bob again.
    expect(play("ana", "chloe")).toEqual(["driss", "bob"]);
    expect(play("chloe", "driss")).toEqual(["bob", "ana"]);
  });
});

describe("a guest's colour", () => {
  let n = 0;
  const make = () => `guest-${n++}`;

  it("is one nobody at the table wears, while there are any left", () => {
    const table: { id: string }[] = [{ id: "ana" }];
    for (let i = 0; i < 6; i++) table.push({ id: guestId(table, make, avatarColor) });
    expect(new Set(table.map((p) => avatarColor(p.id))).size).toBe(7);
  });

  it("spreads the colours evenly at a bigger table", () => {
    const table: { id: string }[] = [];
    for (let i = 0; i < 14; i++) table.push({ id: guestId(table, make, avatarColor) });
    const worn = table.map((p) => table.filter((q) => avatarColor(q.id) === avatarColor(p.id)).length);
    expect(Math.max(...worn)).toBe(2);
  });
});
