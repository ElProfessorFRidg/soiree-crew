import { memo, type ReactElement } from "react";
import { ClipPath, Defs, Path } from "react-native-svg";
import { paint, personTones } from "../colours";
import { all, B, C, G, P, picture, pictureAt, Shout, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize, textWidth } from "../metrics";
import { f1, polyline, seeded, star, type Point } from "../shapes";
import { polar } from "../arcs";
import type { BigWords, CrashLayout } from "./layout";

const { ink, cream, creamShade, amber, coral, red, vermilion, vermilionShade } = paint;
const AMBER_SHADE = "#B97C17";
const BAND = "#24332F";
const BODY = "M0 -190C36 -166 80 -104 80 -18C80 42 68 88 50 122H-50C-68 88 -80 42 -80 -18C-80 -104 -36 -166 0 -190Z";
const FIN = "M-64 44C-104 62 -120 112 -112 170L-46 126Z";
/** The part of its space a rocket takes, without its flame. */
const BOX = [-122, -198, 244, 376] as const;

const fin = (side: 1 | -1, hot: boolean): ReactElement =>
  G(`scale(${side} 1)`, P(FIN, side === 1 ? amber : AMBER_SHADE, ink, 5), side === 1 ? P("M-101 96C-111 118 -114 146 -112 170L-46 126L-50 116Z", AMBER_SHADE) : null, hot ? P("M-92 74L-74 92L-88 104L-70 122", null, ink, 4) : null, P(FIN, null, ink, 5));

/** Everything painted inside the hull. `id` names its clip: two rockets on one screen must not share one. */
const shell = (id: string, heat: number, ...inside: (ReactElement | null)[]): ReactElement =>
  all(
    <Defs>
      <ClipPath id={id}>
        <Path d={BODY} />
      </ClipPath>
    </Defs>,
    P(BODY, cream),
    <Path d="M34 -200H100V140H26C46 80 56 40 56 -20C56 -90 44 -140 20 -190Z" fill={creamShade} clipPath={`url(#${id})`} />,
    heat >= 2 ? <Path d="M-100 34Q0 62 100 34V66Q0 90 -100 66Z" fill={heat >= 4 ? coral : "#F6B9A6"} clipPath={`url(#${id})`} /> : null,
    <Path d="M-100 -200H100V-104Q0 -76 -100 -104Z" fill={heat >= 3 ? amber : heat >= 2 ? coral : vermilion} clipPath={`url(#${id})`} />,
    <Path d="M20 -190C38 -150 48 -118 52 -90L100 -96V-200Z" fill={heat >= 3 ? "#D98A1E" : heat >= 2 ? "#D9604C" : vermilionShade} clipPath={`url(#${id})`} />,
    <Path d="M-100 -104Q0 -76 100 -104" fill="none" stroke={ink} strokeWidth={5} clipPath={`url(#${id})`} />,
    <Path d="M-100 66Q0 88 100 66V112Q0 128 -100 112Z" fill={BAND} stroke={ink} strokeWidth={5} clipPath={`url(#${id})`} />,
    P("M-46 -46C-42 -100 -28 -140 -12 -160", null, heat >= 3 ? cream : "#FFB3A2", 7),
    ...inside,
    P(BODY, null, ink, 5.5),
  );

/** What gives way as it goes on: a seam, a hole that glows, then fire coming out. */
const wear = (heat: number): ReactElement | null =>
  heat === 0
    ? null
    : all(
        heat >= 3 ? P("M52 -62L74 -50L70 -22L54 -30L46 -44Z", heat >= 4 ? amber : BAND, ink, 4) : P("M56 -66L64 -48L54 -36L64 -18", null, ink, 4),
        heat >= 4 ? P("M58 -52L66 -46L64 -32L56 -38Z", cream) : null,
        heat >= 2 ? P("M-72 8L-58 14L-64 28L-50 36", null, ink, 4) : null,
        heat >= 5 ? P("M-78 -40L-62 -34L-58 -14L-72 -8L-78 -20Z", amber, ink, 4) : null,
        heat >= 5 ? all(P("M66 -40C92 -58 88 -82 104 -96C112 -70 116 -44 74 -24Z", vermilion, ink, 4), P("M72 -40C88 -52 90 -64 98 -74C100 -58 98 -44 78 -32Z", amber)) : null,
      );

/** One lit window per person: their colour while they are inside, dark once they are out. */
const lights = (colours: readonly (string | null)[]): ReactElement => {
  const n = colours.length;
  const r = Math.min(10, 58 / Math.max(4, n));
  const step = Math.min(r * 2 + 5, 118 / n);
  return all(
    ...colours.map((colour, i) => {
      const x = (i - (n - 1) / 2) * step;
      return C(x, 95 - x * x * 0.0018, r, colour ?? ink, colour ? ink : "#4B5F5A", 2.5);
    }),
  );
};

interface HullProps {
  k: number;
  stake: number;
  heat: number;
  /** One colour per person at the table, "-" for who is out. Joined, so that the drawing is painted once per change. */
  seats: string;
  word: string;
}

export const Hull = memo(function Hull({ k, stake, heat, seats, word }: HullProps) {
  return pictureAt(
    k,
    BOX,
    P("M-34 118H34L40 140H-40Z", heat >= 3 ? vermilion : "#3A4945", ink, 5),
    fin(1, heat >= 4),
    fin(-1, false),
    shell("hull", heat, wear(heat)),
    T(0, 36, String(stake), "numeral", 138, red, "middle"),
    T(0, 60, word, "title", fitSize(word, "title", 22, 124), ink, "middle"),
    lights(seats.split(",").map((s) => (s === "-" ? null : s))),
  );
});

const FLAMES = [[96, 58, 30], [80, 64, 24], [106, 50, 34]] as const;
export const Flame = memo(function Flame({ k, n }: { k: number; n: number }) {
  const [a, b, c] = FLAMES[n]!;
  const y = (reach: number, part = 1) => f1(138 + reach * part);
  return pictureAt(
    k,
    [-62, 130, 124, 124],
    P(`M-40 138C-58 ${y(a, 0.5)} -26 ${y(a, 0.62)} -20 ${y(a)}C-8 ${y(a, 0.8)} 4 ${y(a, 0.9)} 14 ${y(a, 0.92)}C24 ${y(a, 0.64)} 58 ${y(a, 0.48)} 40 138Z`, vermilion, ink, 5),
    P(`M-27 138C-34 ${y(b, 0.6)} -12 ${y(b, 0.7)} -2 ${y(b)}C12 ${y(b, 0.7)} 34 ${y(b, 0.6)} 27 138Z`, amber),
    P(`M-14 138C-16 ${y(c, 0.6)} -4 ${y(c, 0.8)} 0 ${y(c)}C6 ${y(c, 0.8)} 16 ${y(c, 0.6)} 14 138Z`, cream),
  );
});

/** The trail hangs from the rocket and goes on under the screen: what shows of it is how high it is. */
export const Smoke = memo(function Smoke({ k, phase, left, length, dark }: { k: number; phase: number; left: number; length: number; dark: boolean }) {
  const count = 13;
  const at = (s: number): Point => [-(left * 0.9) * s ** 1.7, length * (1 - (1 - s) ** 1.5)];
  const puffs = Array.from({ length: count + 1 }, (_, n) => count - n).flatMap((i) => {
    const s = (i + phase) / count;
    if (s > 1.02) return [];
    const [x, y] = at(Math.min(1, s));
    return [{ x, y, r: (12 + 40 * s ** 0.8) * k * (1 + 0.15 * ((i % 3) - 1)) }];
  });
  const [body, shade] = dark ? ["#6B7772", "#4B5F5A"] : [cream, "#D8D3C4"];
  return (
    <>
      {pictureAt(1, [-left - 60, -30, left + 130, length + 80], ...puffs.map((p) => C(p.x, p.y, p.r + 3.5, ink)), ...puffs.map((p) => C(p.x, p.y, p.r, shade)), ...puffs.map((p) => C(p.x - p.r * 0.14, p.y - p.r * 0.2, p.r * 0.8, body)))}
    </>
  );
});

/** The ground, the pad and the launch tower. Drawn from the left of the screen, its zero on the top of the pad. */
export const Pad = memo(function Pad({ width, layout, below }: { width: number; layout: CrashLayout; below: number }) {
  const { tower, pad, x, k, parked } = layout;
  const [a, b, top] = [tower.x, tower.x + tower.width, tower.top - pad];
  const arm = parked - pad - 20 * k;
  let cross = "";
  for (let y = top + 8; y < -20; y += 46) cross += `M${f1(a)} ${f1(y)}L${f1(b)} ${f1(Math.min(0, y + 46))}M${f1(b)} ${f1(y)}L${f1(a)} ${f1(Math.min(0, y + 46))}`;
  const posts = `M${f1(a)} ${f1(top)}V0M${f1(b)} ${f1(top)}V0`;
  return pictureAt(
    1,
    [0, top - 10, width, below - top + 10],
    P(cross, null, ink, 9),
    P(cross, null, "#C7533B", 4),
    P(posts, null, ink, 14),
    P(posts, null, vermilion, 7),
    P(`M${f1(b)} ${f1(arm)}H${f1(x - 70 * k)}`, null, ink, 14),
    P(`M${f1(b)} ${f1(arm)}H${f1(x - 74 * k)}`, null, vermilion, 7),
    B(-10, 14, width + 20, below, 0, "#0F4766", ink, 5),
    B(-10, 17, width + 20, 14, 0, "#2C86B5"),
    P(`M${f1(x - 128 * k)} 28L${f1(x - 104 * k)} 0H${f1(x + 104 * k)}L${f1(x + 128 * k)} 28Z`, "#8E9C97", ink, 5),
    P(`M${f1(x + 30 * k)} 2.5H${f1(x + 103 * k)}L${f1(x + 124 * k)} 25.5H${f1(x + 40 * k)}Z`, "#5F6E69"),
  );
});

const CLOUD = "M14 54C-4 52 -2 30 18 32C16 10 46 2 54 20C66 8 90 16 86 34C106 28 118 52 98 54Z";
export const Cloud = memo(function Cloud({ width }: { width: number }) {
  return picture(width, width * 0.5, [0, 0, 120, 60], P(CLOUD, "#4C93BC", ink, 3.5), P("M14 54C4 53 0 46 4 40C30 50 70 48 108 44C110 50 106 54 98 54Z", "#2F7199"), P(CLOUD, null, ink, 3.5));
});
export const Spark = memo(function Spark({ width }: { width: number }) {
  return picture(width, width, [-12, -12, 24, 24], P(star({ cx: 0, cy: 0, spikes: 4, inner: 3, outer: 11, jitter: 0, seed: 1 }), cream));
});

export const CHUTE = { width: 140, height: 154 } as const;
/** Somebody under a parachute with their name on it. No face: a helmet and two arms. */
export const Chute = memo(function Chute({ id, name, k }: { id: string; name: string; k: number }) {
  const { band, edge } = personTones(id);
  const canopy = "M-66 50C-66 -14 66 -14 66 50C56 40 32 40 22 50C10 40 -10 40 -22 50C-32 40 -56 40 -66 50Z";
  const size = fitSize(name, "numeral", 34, 100);
  return pictureAt(
    k,
    [-70, -4, CHUTE.width, CHUTE.height],
    P("M-62 48L-22 98M-22 50L-24 98M22 50L24 98M62 48L22 98", null, ink, 2.5),
    P(canopy, band, ink, 4),
    P("M34 6C54 14 66 28 66 50C60 43 50 41 42 42C44 28 42 16 34 6Z", edge),
    P(canopy, null, ink, 4),
    T(0, 24 + size * 0.32, name, "numeral", size, ink, "middle"),
    P("M-13 118C-13 106 13 106 13 118L10 142H-10Z", edge, ink),
    P("M-10 114L-24 98M10 114L24 98", null, ink, 8),
    P("M-10 114L-24 98M10 114L24 98", null, edge, 3),
    C(0, 100, 11, band, ink),
    P("M-6 98H9", null, ink, 5),
  );
});

// --- the burst

/** Break lines, in the space of the rocket: nose, left flank, right flank, tail. */
const PIECES: readonly { outline: Point[]; x: number; y: number }[] = [
  { outline: [[-130, -210], [-120, -60], [-52, -78], [-20, -52], [14, -84], [60, -58], [120, -72], [130, -210]], x: 0, y: -130 },
  { outline: [[-120, -60], [-52, -78], [-20, -52], [14, -30], [-16, 0], [10, 30], [-4, 44], [-40, 70], [-120, 60]], x: -40, y: 0 },
  { outline: [[-20, -52], [14, -84], [60, -58], [120, -72], [120, 58], [36, 78], [-4, 44], [10, 30], [-16, 0], [14, -30]], x: 44, y: 0 },
  { outline: [[-120, 60], [-40, 70], [-4, 44], [36, 78], [120, 58], [130, 190], [-130, 190]], x: 0, y: 110 },
];
export const SHARDS = PIECES.length;

/** One piece of the hull, around its own middle. */
export const Shard = memo(function Shard({ k, n }: { k: number; n: number }) {
  const { outline, x, y } = PIECES[n]!;
  const shape = polyline(outline, true);
  const id = `shard${n}`;
  const inside = (node: ReactElement) => G(`translate(${-x} ${-y})`, node);
  const parts = n === 3 ? all(fin(1, true), fin(-1, false)) : null;
  return pictureAt(
    k,
    [-110, -110, 220, 220],
    <Defs>
      <ClipPath id={id}>
        <Path d={shape} />
      </ClipPath>
      <ClipPath id={`${id}b`}>
        <Path d={BODY} />
      </ClipPath>
    </Defs>,
    inside(
      all(
        parts,
        <Path d={BODY} fill={n === 0 ? vermilion : n === 3 ? BAND : cream} clipPath={`url(#${id})`} />,
        n === 0 ? <Path d="M-100 -104Q0 -76 100 -104V-40H-100Z" fill={cream} clipPath={`url(#${id}b)`} /> : null,
        <Path d={shape} fill="none" stroke={ink} strokeWidth={9} clipPath={`url(#${id}b)`} />,
        <Path d={BODY} fill="none" stroke={ink} strokeWidth={9} clipPath={`url(#${id})`} />,
      ),
    ),
  );
});

/** For two frames the rocket is only ink on light, already split. */
export const Flash = memo(function Flash({ reach, k }: { reach: number; k: number }) {
  return pictureAt(
    1,
    [-reach * 1.2, -reach * 1.2, reach * 2.4, reach * 2.4],
    P(star({ cx: 0, cy: 0, spikes: 12, inner: reach * 0.34, outer: reach, jitter: 0.24, seed: 8 }), amber),
    G(`scale(${k.toFixed(3)})`, P(BODY, ink), P(FIN, ink), G("scale(-1 1)", P(FIN, ink)), P("M-76 -56L-52 -78L-20 -52L14 -84L60 -58M-20 -52L14 -30L-16 0L10 30L-4 44M-70 60L-40 70L-4 44L36 78L70 62", null, cream, 6)),
  );
});

/** A firework in the colours of whoever it was about: long petals, each with its spark. */
export const Petals = memo(function Petals({ reach, up, colours }: { reach: number; /** Room over its middle: the header stays readable. */ up: number; colours: string }) {
  const all16 = colours.split(",");
  const random = seeded(4);
  const count = 18;
  return pictureAt(
    1,
    [-reach * 1.05, -reach * 1.05, reach * 2.1, reach * 2.1],
    ...Array.from({ length: count }, (_, i) => {
      const colour = all16[i % all16.length]!;
      const turn = (i * 360) / count + 6;
      const rise = Math.cos((turn * Math.PI) / 180);
      const length = Math.min(reach * (i % 2 ? 0.66 : 0.94) * (0.94 + random() * 0.08), rise > 0.05 ? up / rise : reach);
      const w = reach * 0.036;
      return G(
        `rotate(${f1(turn)})`,
        P(`M-3 ${f1(-reach * 0.2)}L${f1(-w)} ${f1(-length * 0.84)}A${f1(w)} ${f1(w)} 0 0 1 ${f1(w)} ${f1(-length * 0.84)}L3 ${f1(-reach * 0.2)}Z`, colour, ink, 4),
        i % 2 ? null : C(0, -length * 0.99, w * 0.8, colour, ink, 4),
      );
    }),
  );
});

/** The hot middle of it, under the words. */
export const Core = memo(function Core({ r, calm }: { r: number; calm: boolean }) {
  return pictureAt(
    1,
    [-r * 1.2, -r * 1.2, r * 2.4, r * 2.4],
    P(star({ cx: 0, cy: 0, spikes: 13, inner: r * 0.62, outer: r, jitter: 0.24, seed: 4 }), calm ? "#2F8F63" : vermilion, ink, 5),
    P(star({ cx: 0, cy: 0, spikes: 11, inner: r * 0.42, outer: r * 0.75, jitter: 0.24, seed: 7 }), amber, ink, 4),
  );
});

export const Words = memo(function Words({ words, width }: { words: BigWords; width: number }) {
  const { size, lines, pitch } = words;
  return picture(width, lines.length * pitch + size * 0.2, null, ...lines.map((line, i) => Shout(width / 2, size * 0.8 + i * pitch, line, size)));
});

const TORN: readonly Point[] = [[-130, -26], [-46, -44], [-14, -12], [16, -46], [44, -14], [70, -44], [130, -30]];
/** The nose, torn off, upside down behind the paper. */
export const Nose = memo(function Nose({ k }: { k: number }) {
  return pictureAt(
    k,
    [-96, -200, 192, 200],
    <Defs>
      <ClipPath id="nose">
        <Path d={`M-130 -210H130V-30L${[...TORN].reverse().map((p) => p.join(" ")).join("L")}Z`} />
      </ClipPath>
      <ClipPath id="noseBody">
        <Path d={BODY} />
      </ClipPath>
    </Defs>,
    <Path d={BODY} fill={cream} clipPath="url(#nose)" />,
    <Path d="M0 -190C36 -166 60 -134 72 -98Q0 -80 -72 -98C-60 -134 -36 -166 0 -190Z" fill={vermilion} stroke={ink} strokeWidth={5} />,
    P("M-46 -106C-38 -134 -24 -152 -12 -162", null, "#FFB3A2", 7),
    <Path d={polyline(TORN)} fill="none" stroke={ink} strokeWidth={9} clipPath="url(#noseBody)" />,
    <Path d={BODY} fill="none" stroke={ink} strokeWidth={9} clipPath="url(#nose)" />,
  );
});

/** Something comes loose each time it gets worse. */
export const Bolt = memo(function Bolt({ k }: { k: number }) {
  const hex = polyline(Array.from({ length: 6 }, (_, i) => polar(i * 60, 11)), true);
  return pictureAt(k, [-14, -14, 28, 28], P(hex, "#8E9C97", ink), C(0, 0, 4, ink));
});

/** A rocket on its fins with the name on a board. The one of whoever took the most has lost its nose and still burns. One unit is 100 of the drawing. */
export const ROCKET_ON_SHELF: ShelfObject = {
  wide: 1.2,
  tall: 1.86,
  draw: ({ name, count, tones, hot, index, unit }) => {
    const q = (unit / 100) * 0.5;
    const size = Math.max(13 / q, fitSize(name, "numeral", 52, 190));
    const plate = Math.max(204, textWidth(name, "numeral", size) + 34);
    const id = `shelf${index}`;
    const cut = "M-140 -84L-52 -84L-34 -106L-12 -78L14 -110L34 -82L56 -100L140 -84V200H-140Z";
    const rocket = all(P("M-34 118H34L40 140H-40Z", "#3A4945", ink, 5), fin(1, false), fin(-1, false));
    return pictureAt(
      q,
      [-128, -372, 256, 380],
      G(
        "translate(0 -172)",
        hot ? all(P("M-52 -72C-86 -132 -40 -154 -34 -196C-12 -186 -6 -172 4 -150C18 -168 22 -182 20 -196C62 -162 76 -118 52 -72Z", vermilion, ink, 5), P("M-32 -72C-50 -112 -26 -128 -20 -154C-4 -138 0 -128 6 -118C14 -126 18 -134 18 -142C42 -118 46 -96 32 -72Z", amber), P("M-14 -72C-22 -92 -8 -102 -2 -116C10 -102 18 -90 12 -72Z", cream)) : null,
        rocket,
        hot
          ? all(
              <Defs>
                <ClipPath id={id}>
                  <Path d={cut} />
                </ClipPath>
                <ClipPath id={`${id}b`}>
                  <Path d={BODY} />
                </ClipPath>
              </Defs>,
              <Path d={BODY} fill={cream} clipPath={`url(#${id})`} />,
              <Path d="M54 -110H100V140H26C46 80 56 40 56 -20Z" fill={creamShade} clipPath={`url(#${id}b)`} />,
              <Path d={BODY} fill="none" stroke={ink} strokeWidth={5.5} clipPath={`url(#${id})`} />,
              P("M-68 -84L-52 -84L-34 -106L-12 -78L14 -110L34 -82L56 -100L68 -86", null, ink, 6),
            )
          : shell(id, 0),
        T(0, 40, count, "numeral", count.length > 2 ? 84 : 116, red, "middle"),
      ),
      B(-plate / 2, -98, plate, 72, 9, tones.band, ink, 6),
      B(-plate / 2 + 6, -40, plate - 12, 9, 0, tones.edge),
      T(0, -64 + size * 0.34, name, "numeral", size, ink, "middle"),
    );
  },
};
