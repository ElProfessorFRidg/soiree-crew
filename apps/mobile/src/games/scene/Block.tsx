import { memo } from "react";
import { paint, personTones } from "./colours";
import { B, picture, T } from "./draw";

interface Props {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Size of the letters. */
  size: number;
  /** Where the name stands when something else is on the board. */
  side?: "start" | "middle" | "end";
}

/** Somebody's name on a painted block. */
export const Block = memo(function Block({ id, name, width, height, size, side = "middle" }: Props) {
  const { band, edge } = personTones(id);
  const under = Math.max(4, Math.min(9, height * 0.12));
  const x = side === "middle" ? width / 2 : side === "start" ? 14 : width - 14;
  return picture(width, height, null, B(1.75, 1.75, width - 3.5, height - 3.5, 7, edge, paint.ink), B(3.5, 3.5, width - 7, height - 7 - under, 5, band), T(x, (height - under) / 2 + size * 0.36, name, "numeral", size, paint.ink, side));
});
