import type { TablePlayer } from "./store";

/** The evening a table was set for, and whether someone arranged it by hand since. */
export interface TableNight {
  key: string;
  touched: boolean;
}

export interface Seat {
  id: string;
  name: string;
  /** Drives tonight: plays without alcohol unless they say otherwise. */
  driver: boolean;
  /** Said they are home. */
  home: boolean;
}

interface Table {
  table: readonly TablePlayer[];
  night: TableNight | null;
  /** First names of people without an account who played on earlier evenings, last ones first. */
  guests: readonly string[];
}

const GUESTS_KEPT = 8;

/** QOL-02, O-49: a table belongs to its evening. */
export const freshPlayer = (id: string, name: string, member: boolean): TablePlayer => ({ id, name, noAlcohol: false, guest: !member, crewMemberId: member ? id : null });

const same = (a: readonly TablePlayer[], b: readonly TablePlayer[]) =>
  a.length === b.length && a.every((p, i) => p.id === b[i]!.id && p.name === b[i]!.name && p.noAlcohol === b[i]!.noAlcohol && p.auto === b[i]!.auto);

/**
 * Who sits at the table when a game opens. A new evening starts from who is there tonight, or from
 * the last table's crew members when no party is on; people without an account are not carried over,
 * only offered again. Once the table was arranged by hand it is left alone, apart from those who went
 * home and those who drive. Returns the same object when nothing changes.
 */
export function seatTable<T extends Table>(state: T, tonight: { key: string; there: readonly Seat[]; crew: readonly { id: string; name: string }[] }): T {
  const newEvening = state.night?.key !== tonight.key;
  const arranged = !newEvening && state.night!.touched;
  const home = new Set(tonight.there.filter((s) => s.home).map((s) => s.id));
  const drivers = new Set(tonight.there.filter((s) => s.driver).map((s) => s.id));
  const present = tonight.there.filter((s) => !s.home);
  // What the last evening left behind: a driver of that night may drink tonight.
  const old = newEvening ? state.table.map((p) => ({ ...p, noAlcohol: p.noAlcohol && !p.auto, auto: undefined, added: undefined })) : state.table;

  let table: TablePlayer[];
  if (arranged) table = [...old];
  else {
    const people = present.length >= 2 ? present : tonight.crew;
    const known = new Map(old.filter((p) => p.crewMemberId).map((p) => [p.crewMemberId!, p]));
    const names = new Map(people.map((p) => [p.id, p.name]));
    const kept = old.filter((p) => (p.crewMemberId ? names.has(p.crewMemberId) : !newEvening));
    // Without a party, last time's table is a better guess than everyone from every crew.
    const joining = present.length >= 2 || !kept.length ? people.filter((p) => !known.has(p.id)) : [];
    table = [...kept, ...joining.map((p) => freshPlayer(p.id, p.name, true))];
  }
  table = table
    .filter((p) => p.added || !p.crewMemberId || !home.has(p.crewMemberId))
    .map((p) => (p.crewMemberId && drivers.has(p.crewMemberId) && p.auto === undefined && !p.noAlcohol ? { ...p, noAlcohol: true, auto: true } : p));

  const left = newEvening ? state.table.filter((p) => !p.crewMemberId).map((p) => p.name) : [];
  const guests = left.length ? [...new Set([...left, ...state.guests])].slice(0, GUESTS_KEPT) : state.guests;
  if (!newEvening && same(table, state.table)) return state;
  return { ...state, table, guests, night: { key: tonight.key, touched: arranged } };
}
