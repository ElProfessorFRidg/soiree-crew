import type { ReactElement } from "react";
import { isRed, type PlayingCard, type Suit } from "@crew/games";
import { paint } from "./colours";
import { all, B, G, P, T } from "./draw";
import { fitSize } from "./metrics";

const SUITS: Readonly<Record<Suit, string>> = {
  hearts: "M0 42C-14 26 -44 6 -44 -18C-44 -44 -10 -46 0 -20C10 -46 44 -44 44 -18C44 6 14 26 0 42Z",
  diamonds: "M0 -48L36 0L0 48L-36 0Z",
  spades: "M0 -46C12 -26 44 -8 44 14C44 36 16 38 6 22C7 32 12 40 18 45H-18C-12 40 -7 32 -6 22C-16 38 -44 36 -44 14C-44 -8 -12 -26 0 -46Z",
  clubs: "M-7 16C-18 34 -46 26 -44 4C-43 -12 -28 -18 -18 -12C-30 -34 -14 -48 0 -48C14 -48 30 -34 18 -12C28 -18 43 -12 44 4C46 26 18 34 7 16C8 30 12 40 18 46H-18C-12 40 -8 30 -7 16Z",
};
const BACK = "#28529A";

/** A playing card one can read from across the table: a value as big as the card allows, its suit under it. */
export function bigCard(card: PlayingCard, letter: string, width: number, height: number): ReactElement {
  const ink = isRed(card) ? paint.red : paint.ink;
  const size = fitSize(letter, "numeral", height * 0.62, width * 0.8);
  return all(
    B(3, 3, width - 6, height - 6, 12, paint.cream, paint.ink, 5),
    B(11, 11, width - 22, height - 22, 7, null, ink, 3.5),
    T(width / 2, height * 0.55, letter, "numeral", size, ink, "middle"),
    G(`translate(${width / 2} ${height * 0.755}) scale(${(height * 0.27) / 100})`, P(SUITS[card.suit], ink)),
  );
}

/** The one nobody has seen yet. */
export const cardBack = (width: number, height: number): ReactElement =>
  all(B(3, 3, width - 6, height - 6, 12, BACK, paint.ink, 5), B(11, 11, width - 22, height - 22, 7, null, paint.cream, 3.5), T(width / 2, height * 0.75, "?", "numeral", height * 0.7, paint.cream, "middle"));
