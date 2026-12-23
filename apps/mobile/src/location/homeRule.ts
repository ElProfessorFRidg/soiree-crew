import { metersBetween, type Point } from "./distance";

/** Home as this person said it, and the other place they called home once since. */
export interface SavedHome extends Point {
  other?: Point;
}

const SAME_PLACE_M = 200;

/**
 * What "Chez moi", said from `here`, changes. One tap somewhere else (a parent's place, a mistake in a
 * bar) does not move home; the same place said twice does: people move.
 */
export function homeAfter(saved: SavedHome | null, here: Point): SavedHome {
  const at = { lat: here.lat, lng: here.lng };
  if (!saved || metersBetween(saved, at) <= SAME_PLACE_M) return at;
  if (saved.other && metersBetween(saved.other, at) <= SAME_PLACE_M) return at;
  return { lat: saved.lat, lng: saved.lng, other: at };
}
