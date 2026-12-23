import { shuffle, type Random } from "./random";

/** O-92: teams drawn at the table, and a knockout between them. Nothing here leaves the phone. */
export const MAX_TEAMS = 8;

/** Everyone in a team, sizes never more than one apart; who gets the bigger team is part of the draw. */
export function drawTeams(names: readonly string[], count: number, rng: Random): string[][] {
  const size = Math.max(2, Math.min(count, names.length, MAX_TEAMS));
  const teams: string[][] = Array.from({ length: size }, () => []);
  shuffle(rng, names).forEach((name, i) => teams[i % size]!.push(name));
  return teams;
}

export interface Match {
  /** Index of each side; null while the match before is not played. */
  a: number | null;
  b: number | null;
  /** Nobody on the other side: through without playing. */
  bye: boolean;
  winner: number | null;
}

/** Rounds from the first to the final. */
export type Bracket = Match[][];

/**
 * A knockout for any number of sides from two on. Byes are spread over the first round, one per match
 * at most, so nobody skips a round against nobody twice.
 */
export function makeBracket(sides: number, rng: Random): Bracket {
  const order = shuffle(rng, Array.from({ length: sides }, (_, i) => i));
  let slots = 2;
  while (slots < sides) slots *= 2;
  const matches = slots / 2;
  const first: Match[] = Array.from({ length: matches }, (_, i) => {
    const a = order[i]!;
    const b = order[matches + i] ?? null;
    return { a, b, bye: b === null, winner: b === null ? a : null };
  });
  const rounds: Bracket = [first];
  for (let left = matches / 2; left >= 1; left /= 2) rounds.push(Array.from({ length: left }, () => ({ a: null, b: null, bye: false, winner: null })));
  return fill(rounds);
}

/** Every later match takes the winners of the two before it; a winner who is no longer in it is taken back. */
function fill(rounds: Bracket): Bracket {
  const out: Bracket = [rounds[0]!];
  for (let r = 1; r < rounds.length; r++) {
    const before = out[r - 1]!;
    out.push(
      rounds[r]!.map((match, i) => {
        const a = before[2 * i]!.winner;
        const b = before[2 * i + 1]!.winner;
        const winner = match.winner !== null && a !== null && b !== null && (match.winner === a || match.winner === b) ? match.winner : null;
        return { a, b, bye: false, winner };
      }),
    );
  }
  return out;
}

/** Says who won a match; tapping the winner again takes it back. Matches waiting for a side do not move. */
export function setWinner(bracket: Bracket, round: number, index: number, side: number): Bracket {
  const match = bracket[round]?.[index];
  if (!match || match.bye || match.a === null || match.b === null || (side !== match.a && side !== match.b)) return bracket;
  return fill(bracket.map((matches, r) => (r === round ? matches.map((m, i) => (i === index ? { ...m, winner: m.winner === side ? null : side } : m)) : matches)));
}

/** The match to play now: the first one with both sides and no winner. */
export function nextMatch(bracket: Bracket): { round: number; index: number } | null {
  for (const [round, matches] of bracket.entries()) {
    const index = matches.findIndex((m) => m.a !== null && m.b !== null && m.winner === null);
    if (index >= 0) return { round, index };
  }
  return null;
}

export const championOf = (bracket: Bracket): number | null => bracket[bracket.length - 1]?.[0]?.winner ?? null;
