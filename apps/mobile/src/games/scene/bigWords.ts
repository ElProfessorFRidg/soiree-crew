import { textWidth } from "./metrics";
import { clamp } from "./shapes";

export interface BigWords {
  size: number;
  lines: string[];
  /** From one line to the next. */
  pitch: number;
}

/** A shout as big as its box allows, on as many lines as that takes. */
export function bigWords(text: string, width: number, height: number, largest: number, most = 3): BigWords {
  const words = text.split(" ");
  let best: BigWords = { size: 0, lines: [text], pitch: 0 };
  let longest = Infinity;
  // Every way to cut a few words in at most `most` lines.
  const cut = (from: number, lines: string[]) => {
    if (from === words.length) {
      const widest = Math.max(...lines.map((line) => textWidth(line, "numeral", 1)));
      const size = clamp(Math.min(width / widest, height / (lines.length * 0.92)), 0, largest);
      // As big either way: the lines closest to the same length.
      if (size > best.size + 0.5 || (size > best.size - 0.5 && lines.length === best.lines.length && widest < longest)) {
        best = { size, lines, pitch: size * 0.92 };
        longest = widest;
      }
      return;
    }
    if (lines.length === most) return;
    for (let to = from + 1; to <= words.length; to++) cut(to, [...lines, words.slice(from, to).join(" ")]);
  };
  cut(0, []);
  return best;
}
