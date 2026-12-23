/**
 * Widths of the characters of four Archivo faces, measured once from assets/fonts: a drawing has to know
 * how wide a name is before it is painted, and React Native only says so after a layout pass.
 * Two base-36 digits per character, in units of 1/500 em, in the order of codes below.
 */
export type Face = "numeral" | "title" | "bold" | "body";

export const FONT: Record<Face, string> = { numeral: "Archivo-Numeral", title: "Archivo-Title", bold: "Archivo-Bold", body: "Archivo-Body" };

/** Height of a capital, in em. */
export const CAP: Record<Face, number> = { numeral: 0.703, title: 0.688, bold: 0.688, body: 0.688 };

const WIDTHS: Record<Face, string> = {
  numeral: "1j3p5i6y5kab7v2z5f5f557c333c333v66565y646263675i606733337c7c7c5w9k7d6x75736f5l7k753o6b73609t777p6r7p736j6m706ta56y6p6m5f3v5f7c5a2r66645v645y405s6336386f369163616464445k43635r8v685o5c5f2u5f7c1j3p656i966p2u5x3b864a6q7c862t5k7c3n3n2r64702x2l3n446qa0a0a05w7d7d7d7d7d7daa756f6f6f6f3o3o3o3o73777p7p7p7p7p7c7p707070706p6o6q6666666666668x5v5y5y5y5y36363636616361616161617c61636363635o645o7d667d667d66755v755v755v755v736473646f5y6f5y6f5y6f5y6f5y7k5s7k5s7k5s7k5s756375633o363o363o363o363o369y6e6b38736f6f603660366036603660367763776377636377637p617p617p61ak947344734473446j5k6j5k6j5k6j5k6m436m436m43706370637063706370637063a58v6p5o6p6m5c6m5c6m5c402u2u57579939",
  title: "203w5m7f6ab88v3455555c7s3i3t3i3y6y6e6v6y6u6y6y6j6v6y3o3o7s7s7s6qb488828a8a7k6r8u8g3u6z8c6tam8i8x7q8x887k7h8d7wb7827z7k4z3y4z7s5w2v6w6y6o6y6t446q6w3c3c6w3cab6w6x6y6y4i6a4b6w6a9m6s695z5833587s203w6w748s7g336v3p924n6z7s923c5k7s48482v6y7i3k2r484j6zasasas6q888888888888bf8a7k7k7k7k3u3u3u3u8a8i8x8x8x8x8x7s8x8d8d8d8d7z7s7d6w6w6w6w6w6waf6o6t6t6t6t3c3c3c3c6z6w6x6x6x6x6x7s6x6w6w6w6w696y69886w886w886w8a6o8a6o8a6o8a6o8a6y8a6y7k6t7k6t7k6t7k6t7k6t8u6q8u6q8u6q8u6q8g6w8g6w3u3c3u3c3u3c3u3c3u3cas6o6z3c8c6w6w6t3c6t3c6t3c6t3c6t3c8i6w8i6w8i6w6w8i6w8x6x8x6x8x6xcvaq884i884i884i7k6a7k6a7k6a7k6a7h4b7h4b7h4b8d6w8d6w8d6w8d6w8d6w8d6wb79m7z697z7k5z7k5z7k5z4436365m5mam32",
  bold: "2q476c8c7qdjam3j52525o8x4a4n4a468a8a8a8a8b8a8a8a8a8a4o4o8x8x8x8jdxa2a1a7aa9i8nb5ah478ea388c4ahb19hb1a59g8xae9nde9t9q934v464v8x7736828g7z8g844j8g8d3q3o7x3qce8d8j8g8g5a7q4r8d7mb37y7m785h3j5h8x2q478b8c8b8a3j8b4jaq5j808xaq4a5k8x5656368f8k4n3b565h80cccccc8ja2a2a2a2a2a2dya79i9i9i9i47474747aaahb1b1b1b1b18xb1aeaeaeae9q9p8t828282828282cs7z848484843q3q3q3q8p8d8j8j8j8j8j8x8j8d8d8d8d7m8g7ma282a282a282a77za77za77za77zaa8gaa8g9i849i849i849i849i84b58gb58gb58gb58gah8dah8d473q473q473q473q473qck7e8e3oa37x7x883q883q883q883q883qah8dah8dah8d8dah8db18jb18jb18jgpdfa55aa55aa55a9g7q9g7q9g7q9g7q8x4r8x4r8x4rae8dae8dae8dae8dae8dae8ddeb39q7m9q9378937893784i3w3w6s6sdj2y",
  body: "2x3t578373d79m2x4y4y5o8p3v4n3v437z797w7z7q7y7z7p7z7z44448p8p8p81dz9h9pa4a79f8ib2a83q7s977gbsa8ay99aya49d8fa690cu9g948u4443448p6r2m7l7w787w7m3w7q7u35347535by7u7x7w7w4m73457t70a275706x4x3f4x8p2x3t7w7x7x7t3f7w3wag5d7n8pag465k8p4t4t2m7w7v4n2x4t5a7nbrbrbr819h9h9h9h9h9hdwa49f9f9f9f3q3q3q3qa7a8ayayayayay8paya6a6a6a6949g8m7l7l7l7l7l7lcf787m7m7m7m353535357w7u7x7x7x7x7x8p7x7t7t7t7t707t709h7l9h7l9h7la478a478a478a478a77wa77w9f7m9f7m9f7m9f7m9f7mb27qb27qb27qb27qa87ua87u3q353q353q353q353q35bi687s349775757g357g357g357g357g35a87ua87ua87u7ua87tay7xay7xay7xh3d0a44ma44ma44m9d739d739d739d738f458f458f45a67ta67ta67ta67ta67ta67tcua29470948u6x8u6x8u6x3w3c3c5h5hbq2p",
};

/** Basic Latin, Latin-1, Latin Extended-A, then the quotes, the ellipsis and the narrow space. */
const codes: number[] = [];
for (let i = 0x20; i < 0x7f; i++) codes.push(i);
for (let i = 0xa0; i < 0x180; i++) if (i !== 0xad) codes.push(i);
codes.push(0x2019, 0x2018, 0x201c, 0x201d, 0x2026, 0x202f);
const position = new Map(codes.map((code, i) => [code, i]));

/** Letters Archivo lacks (Cyrillic, emoji) come from the system font, which is wider: better too small than cut. */
const FOREIGN: Record<Face, number> = { numeral: 0.74, title: 0.72, bold: 0.7, body: 0.66 };

export function textWidth(text: string, face: Face, size: number): number {
  let em = 0;
  for (const char of text) {
    const at = position.get(char.codePointAt(0) ?? 0);
    em += at === undefined ? FOREIGN[face] : (Number.parseInt(WIDTHS[face].slice(at * 2, at * 2 + 2), 36) * 2) / 1000;
  }
  return em * size;
}

/** The largest size, `max` at most, at which the text holds in `width`. */
export function fitSize(text: string, face: Face, max: number, width: number): number {
  return Math.min(max, width / Math.max(0.01, textWidth(text, face, 1)));
}

function wrapOnce(words: readonly string[], face: Face, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const longer = line ? `${line} ${word}` : word;
    if (line && textWidth(longer, face, size) > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  lines.push(line);
  return lines;
}

/** Lines of about the same length, in as few lines as the width allows. Breaks on plain spaces only. */
export function wrapText(text: string, face: Face, size: number, width: number): string[] {
  const words = text.split(" ");
  let lines = wrapOnce(words, face, size, width);
  // The narrowest column with as many lines is the one where they are the most even.
  let narrow = lines.length > 1 ? width * 0.55 : width;
  let wide = width;
  while (wide - narrow > 2) {
    const middle = (narrow + wide) / 2;
    const next = wrapOnce(words, face, size, middle);
    if (next.length > lines.length || next.some((line) => textWidth(line, face, size) > width)) narrow = middle;
    else {
      lines = next;
      wide = middle;
    }
  }
  return lines;
}
