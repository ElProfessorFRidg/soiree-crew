import { memo } from "react";
import { picture, Shout } from "./draw";
import type { BigWords } from "./bigWords";

/** A shout: cream letters in ink, one line under the other, as big as their box allows. */
export const Words = memo(function Words({ words, width, fill }: { words: BigWords; width: number; fill?: string }) {
  const { size, lines, pitch } = words;
  return picture(width, lines.length * pitch + size * 0.2, null, ...lines.map((line, i) => Shout(width / 2, size * 0.8 + i * pitch, line, size, fill)));
});
