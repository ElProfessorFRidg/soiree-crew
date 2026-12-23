import { textWidth, wrapText, type Face } from "./metrics";

export interface Sentence {
  size: number;
  lines: string[];
  pitch: number;
  height: number;
}

/** A sentence to read aloud, as large as its box allows, never below `smallest`. */
export function sentence(text: string, face: Face, width: number, height: number, largest: number, smallest: number, leading = 1.1): Sentence {
  for (let size = largest; ; size -= 1) {
    const small = size <= smallest;
    const at = small ? smallest : size;
    const lines = wrapText(text, face, at, width);
    const pitch = at * leading;
    if (small || (lines.length * pitch <= height && lines.every((line) => textWidth(line, face, at) <= width))) return { size: at, lines, pitch, height: lines.length * pitch };
  }
}
