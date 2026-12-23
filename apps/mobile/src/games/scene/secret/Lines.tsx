import { memo } from "react";
import { paint } from "../colours";
import { picture, T } from "../draw";
import type { Sentence } from "../sentence";

/** A sentence written on the ground, line by line, in the middle of its box or from its left edge. */
export const Lines = memo(function Lines({ words, width, left = false, fill = paint.cream }: { words: Sentence; width: number; left?: boolean; fill?: string }) {
  const { size, lines, pitch, height } = words;
  return picture(width, height + size * 0.3, null, ...lines.map((line, i) => T(left ? 0 : width / 2, size * 0.86 + i * pitch, line, "title", size, fill, left ? "start" : "middle")));
});
