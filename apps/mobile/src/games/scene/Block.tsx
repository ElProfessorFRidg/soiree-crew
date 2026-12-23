import { memo } from "react";
import { paint, personTones } from "./colours";
import { B, picture, T } from "./draw";

/** Somebody's name in the middle of a painted block, `size` being the size of its letters. */
export const Block = memo(function Block({ id, name, width, height, size }: { id: string; name: string; width: number; height: number; size: number }) {
  const { band, edge } = personTones(id);
  const under = Math.max(4, Math.min(9, height * 0.12));
  return picture(width, height, null, B(1.75, 1.75, width - 3.5, height - 3.5, 7, edge, paint.ink), B(3.5, 3.5, width - 7, height - 7 - under, 5, band), T(width / 2, (height - under) / 2 + size * 0.36, name, "numeral", size, paint.ink, "middle"));
});
