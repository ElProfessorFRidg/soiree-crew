import { createElement, memo, type ReactElement, type ReactNode } from "react";
import { ClipPath, Defs, G as Group } from "react-native-svg";
import type { BigDeckKind } from "@crew/games";
import { paint, personTones, type PersonTones } from "../colours";
import { all, B, C, G, P, picture, pictureAt, T } from "../draw";
import type { ShelfObject } from "../EndShelf";
import { fitSize, textWidth } from "../metrics";
import { f1, polyline, star, type Point } from "../shapes";
import { LINE, MARGIN, tear, type DeckLayout, type FaceText } from "./layout";

const { ink, cream, creamShade, amber, amberEdge, coral, red, vermilion, vermilionShade } = paint;
/** The back of the cards. */
const FIELD = "#B32E24";
export const KIND: Record<BigDeckKind, string> = { dare: red, rule: "#1B6A98", vote: "#1F6B43", minigame: "#8F2F62" };

const quad = (x: number, y: number, dx: number, dy: number) => `M${f1(x)} ${f1(y - dy)}L${f1(x + dx)} ${f1(y)}L${f1(x)} ${f1(y + dy)}L${f1(x - dx)} ${f1(y)}Z`;

/** Cream edge, red field, cream lozenges, and across it the name of whoever draws. */
export const Back = memo(function Back({ card, id, name }: { card: DeckLayout["card"]; id?: string; name?: string }) {
  const { width: cw, height: ch, radius } = card;
  const m = 15;
  const w = cw - 2 * m;
  const h = ch - 2 * m;
  const band = Math.min(h * 0.31, 150 * Math.max(1, cw / 338));
  const by = (ch - band) / 2;
  const across = Math.max(5, Math.round(w / 62));
  const dx = w / across;
  const down = Math.max(1, Math.round((by - m) / (dx * 0.8)));
  const dy = (by - m) / down;
  let lozenges = "";
  let hearts = "";
  for (const top of [m, by + band])
    for (let i = 0; i < across; i++)
      for (let j = 0; j < down; j++) {
        const x = m + dx * (i + 0.5);
        const y = top + dy * (j + 0.5);
        lozenges += quad(x, y, dx * 0.5, dy * 0.5);
        hearts += quad(x, y, dx * 0.24, dy * 0.24);
      }
  const tones = id ? personTones(id) : null;
  const size = name ? fitSize(name, "numeral", Math.min(band * 0.98, (band - 13) * 1.12, 210), w - 26) : 0;
  return picture(
    cw,
    ch,
    null,
    B(2, 2, cw - 4, ch - 4, radius, cream, ink),
    B(m, m, w, h, 9, FIELD, ink, 3),
    P(lozenges, cream),
    P(hearts, FIELD),
    tones && name
      ? all(B(m, by, w, band, 0, tones.band, ink), B(m + 1.7, by + band - 13, w - 3.4, 11, 0, tones.edge), T(cw / 2, by + band / 2 - 5.5 + size * 0.355, name, "numeral", size, ink, "middle"))
      : all(B(m, by, w, band, 0, cream, ink), P(quad(cw / 2, by + band / 2, band * 0.3, band * 0.3), FIELD, ink)),
  );
});

/** What is left of the deck, from the side: a line every few cards. */
export const Pile = memo(function Pile({ card, thick, cards, full }: { card: DeckLayout["card"]; thick: number; cards: number; full: number }) {
  const { width: w, height: h, radius: r } = card;
  if (cards <= 0) return null;
  const t = Math.max(2, Math.round((thick * cards) / Math.max(1, full)));
  const sheets = Math.max(1, Math.ceil(cards / 5));
  const foot = (y: number) => `A${r} ${r} 0 0 0 ${2 + r} ${f1(h - 2 + y)}H${f1(w - 2 - r)}A${r} ${r} 0 0 0 ${f1(w - 2)} ${f1(h - r + y)}`;
  return picture(
    w,
    h + t + 4,
    null,
    P(`M2 ${r}V${f1(h - r + t)}${foot(t)}V${r}Z`, cream, ink),
    ...Array.from({ length: sheets - 1 }, (_, i) => P(`M2 ${f1(h - r + (t * (i + 1)) / sheets)}${foot((t * (i + 1)) / sheets)}`, null, "#8F866D", 1.7)),
  );
});

// --- one drawing per kind of card, in a box of 300 by 220 from the top left

const match = (): ReactElement =>
  all(
    P("M8 204L22 218L190 128L176 108Z", "#E3AF7C", ink),
    P("M15 211L22 218L190 128L183 118Z", "#B07A48"),
    P("M8 204L22 218L190 128L176 108Z", null, ink),
    P("M206 4C214 34 262 58 256 108C252 146 226 160 200 158C166 156 144 134 148 100C150 80 164 74 168 52C182 60 184 72 184 80C198 62 208 36 206 4Z", vermilion, ink),
    P("M206 58C212 78 238 92 234 118C231 138 216 146 200 145C180 144 167 130 170 112C172 100 180 96 183 86C190 92 192 98 192 104C200 92 206 76 206 58Z", amber),
    P("M204 98C208 108 220 114 218 126C216 134 208 138 200 137C192 136 186 130 188 122C190 114 202 112 204 98Z", cream),
    G("translate(188 119) rotate(-31)", P("M-22 -15H8C20 -15 26 -8 26 0S20 15 8 15H-22Z", vermilionShade, ink), P("M-14 -7H8", null, coral, 6)),
  );

/** Toy handcuffs, a ring in the colour of each. */
function cuffs(a: PersonTones, b: PersonTones): ReactElement {
  const ring = (x: number, y: number, r: number, t: PersonTones, turn: number) =>
    G(
      `translate(${x} ${y}) rotate(${turn})`,
      C(0, 0, r, null, ink, 29),
      C(0, 0, r, null, t.band, 22),
      P(`M${-r - 6} 8A${r + 6} ${r + 6} 0 0 0 ${r * 0.5} ${r * 0.92}`, null, t.edge, 8),
      B(r - 20, -25, 44, 50, 9, t.band, ink),
      B(r - 18.4, 12, 40.8, 11, 3, t.edge),
      C(r + 2, -6, 5.5, ink),
      P(`M${r + 2} -4v10`, null, ink, 4.5),
    );
  const link = (x: number, y: number) => G(`translate(${x} ${y}) rotate(-24)`, B(-19, -11, 38, 22, 11, null, ink, 14), B(-19, -11, 38, 22, 11, null, creamShade, 7));
  return all(link(126, 121), link(173, 100), ring(58, 152, 46, a, -24), ring(242, 68, 46, b, 156), link(149, 111));
}

function gavel(): ReactElement {
  const wood = "#B4622F";
  const dark = "#8A431C";
  return all(
    P("M30 184H168V214H30Z", dark, ink),
    P("M44 164H154V186H44Z", wood, ink),
    P("M126 166H152.3V184.3H126Z", dark),
    G(
      "translate(150 92) rotate(-32)",
      P("M52 -11H168C176 -11 180 -6 180 1S176 13 168 13H52Z", wood, ink),
      P("M54 4H178C177 9 173 11.3 168 11.3H54Z", dark),
      B(-46, -68, 100, 136, 8, wood, ink),
      B(26, -66.2, 26, 132.4, 3, dark),
      B(-54, -76, 116, 30, 7, amber, ink),
      B(34, -74, 26, 26, 4, amberEdge),
      B(-54, 46, 116, 30, 7, amber, ink),
      B(34, 48, 26, 26, 4, amberEdge),
      P("M-34 -36V30", null, "#D98B57", 7),
    ),
    P("M14 142L34 152M18 108L38 128M188 176L208 180", null, ink, 6),
  );
}

/** The paper goes into the box. */
function ballot(): ReactElement {
  const green = "#2E8B57";
  const dark = "#1F6B43";
  return all(
    P("M50 104H250L240 214H60Z", green, ink),
    P("M206 105.7H248L238.4 212.3H196Z", dark),
    P("M58 54H242L272 84H28Z", "#4FB07C", ink),
    P("M96 64H204L210 76H90Z", ink),
    P("M104 72L96 4L184 -4L198 72Z", cream, ink),
    P("M166 0L183 -2L196 70.5H178Z", creamShade),
    P("M122 20L160 54M158 17L125 57", null, red, 10),
    P("M28 84H272V108H28Z", green, ink),
    P("M222 85.7H270.3V106.3H222Z", dark),
    B(100, 126, 100, 66, 8, cream, ink),
    P("M126 158L143 175L175 141", null, dark, 11),
    P("M60 6L74 22M36 30L54 38M236 8L224 24", null, ink, 6),
  );
}

const PIPS: Record<number, readonly Point[]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  5: [[0.26, 0.26], [0.74, 0.26], [0.5, 0.5], [0.26, 0.74], [0.74, 0.74]],
  6: [[0.27, 0.22], [0.27, 0.5], [0.27, 0.78], [0.73, 0.22], [0.73, 0.5], [0.73, 0.78]],
};
/** Two dice: a unit square laid on the three faces that show. */
function dice(): ReactElement {
  const die = (x: number, y: number, s: number, turn: number, colours: readonly string[], values: readonly number[]) => {
    const [u, v, w]: Point[] = [[s * 0.87, -s * 0.5], [s * 0.87, s * 0.5], [0, s]];
    const face = (o: Point, p: Point, q: Point, n: number) =>
      all(
        P(polyline([o, [o[0] + p[0], o[1] + p[1]], [o[0] + p[0] + q[0], o[1] + p[1] + q[1]], [o[0] + q[0], o[1] + q[1]]], true), colours[n]!, ink),
        G(`matrix(${[...p, ...q, ...o].map(f1).join(" ")})`, ...PIPS[values[n]!]!.map(([cx, cy]) => C(cx, cy, 0.105, cream))),
      );
    const corner: Point = [-s * 0.87, -s * 0.5];
    return G(`translate(${x} ${y}) rotate(${turn})`, face(corner, u!, v!, 0), face(corner, v!, w!, 1), face([0, 0], u!, w!, 2));
  };
  return all(die(196, 112, 86, 9, ["#F0705A", vermilion, vermilionShade], [5, 3, 6]), die(70, 152, 54, -16, ["#BC5B88", "#8F2F62", "#692046"], [2, 1, 5]), P("M96 60L112 74M132 26L140 46", null, ink, 6));
}

/** Two boxing gloves meet, one in the colour of each. */
function gloves(a: PersonTones, b: PersonTones): ReactElement {
  const body = "M26 -40C46 -62 104 -62 122 -30C132 -10 130 22 116 38C100 56 52 56 26 44Z";
  const thumb = "M30 -4C44 -22 78 -22 86 -4C92 12 80 26 62 26C48 26 40 22 30 18";
  const glove = (t: PersonTones) =>
    all(
      P("M-14 -36H30V44H-14Z", cream, ink),
      P("M-12.3 26H28V42.3H-12.3Z", creamShade),
      P("M8 -34V42", null, vermilion, 9),
      P(body, t.band, ink),
      P("M118 -36C132 -10 130 22 116 38C100 56 52 56 27.6 43C74 44 122 18 108 -48Z", t.edge),
      P("M46 -42C62 -50 82 -48 92 -40", null, cream, 6),
      P(body, null, ink),
      P(`${thumb}Z`, t.band),
      P(thumb, null, ink),
      P("M84 0C84 14 74 22 62 23.5C52 23.5 44 21 36 18C54 20 74 14 84 0Z", t.edge),
    );
  return all(
    G("translate(150 104)", P(star({ cx: 0, cy: 0, spikes: 9, inner: 48, outer: 92, jitter: 0.12, seed: 4 }), amber, ink)),
    G("translate(24 132) rotate(-14)", glove(a)),
    G("translate(276 132) scale(-1 1) rotate(-14)", glove(b)),
  );
}

/** Tight box of each drawing: x, y, width, height. */
const DRAWN = {
  dare: { box: [6, 2, 254, 218], art: match },
  dareOther: { box: [-6, 4, 312, 212], art: cuffs },
  rule: { box: [8, 8, 292, 208], art: gavel },
  vote: { box: [26, -6, 248, 224], art: ballot },
  minigame: { box: [14, 8, 262, 206], art: dice },
  minigameOther: { box: [0, 10, 300, 182], art: gloves },
} as const;

export interface FaceSpec {
  kind: BigDeckKind;
  id: string;
  name: string;
  otherId: string | null;
  /** "Dare", "Rule"... */
  label: string;
  set: FaceText;
}

function faceArt({ card, scale }: DeckLayout, { kind, id, name, otherId, label, set }: FaceSpec): ReactNode[] {
  const { width: w, height: h, radius } = card;
  const { size, lines, top, height } = set.text;
  const drawn = DRAWN[otherId && (kind === "dare" || kind === "minigame") ? (`${kind}Other` as const) : kind];
  const [bx, by, bw, bh] = drawn.box;
  const from = top + height + 10;
  const room = h - from - 16 - (set.beside ? 0 : set.kind.size * 0.86);
  const k = Math.min((set.beside ? w - MARGIN * 2 - textWidth(label, "numeral", set.kind.size) - 6 : w - 30) / bw, room / bh, 1.32 * scale);
  const x = set.beside ? 14 : (w - bw * k) / 2 - (kind === "vote" ? 18 : 4) * k;
  const y = from + (room - bh * k) * 0.6;
  return [
    B(2, 2, w - 4, h - 4, radius, cream, ink),
    T(MARGIN - 3, set.name.y, name, "numeral", set.name.size),
    ...lines.map((line, i) => T(MARGIN, top + size * (0.86 + i * LINE), line, "title", size)),
    set.picture && k > 0.12 ? G(`translate(${f1(x - bx * k)} ${f1(y - by * k)}) scale(${k.toFixed(3)})`, drawn.art(personTones(id), personTones(otherId ?? id))) : null,
    T(w - MARGIN, h - MARGIN - 2, label, "numeral", set.kind.size, KIND[kind], "end"),
  ];
}

export const Face = memo(function Face({ layout, face }: { layout: DeckLayout; face: FaceSpec }) {
  return picture(layout.card.width, layout.card.height, null, ...faceArt(layout, face));
});

const clip = (id: string, d: string) => createElement(Defs, null, createElement(ClipPath, { id }, P(d, "#000")));

/** One half of a refused card: 0 on the left, 1 on the right. */
export const Half = memo(function Half({ layout, face, side }: { layout: DeckLayout; face: FaceSpec; side: 0 | 1 }) {
  const { width: w, height: h } = layout.card;
  const line = tear(w, h);
  const edge = line.map(([x, y]) => `${f1(x)} ${f1(y)}`).join("L");
  const id = `half${side}`;
  return picture(
    w,
    h,
    null,
    clip(id, side === 0 ? `M0 0L${edge}L0 ${f1(h)}Z` : `M${f1(w)} 0L${edge}L${f1(w)} ${f1(h)}Z`),
    createElement(Group, { clipPath: `url(#${id})` }, ...faceArt(layout, face), P(polyline(line.map(([x, y]): Point => [x + (side ? 3 : -3), y])), null, cream, 9), P(`M${edge}`, null, ink, 3)),
  );
});

/** The line a card would tear along, shown while it is pushed to the left. */
export const TearLine = memo(function TearLine({ card }: { card: DeckLayout["card"] }) {
  return picture(card.width, card.height, null, P(polyline(tear(card.width, card.height)), null, ink, 4));
});

const RAGGED: readonly Point[] = [[-42, -58], [-30, -64], [-19, -56], [-7, -65], [5, -57], [17, -66], [29, -58], [42, -65]];

/** A card with a painted band. The one of whoever took the most is torn. One unit is 100 of the drawing. */
export const CARD_ON_SHELF: ShelfObject = {
  wide: 1,
  tall: 1.36,
  draw: ({ id, name, count, tones, hot, unit }) => {
    const q = unit / 100;
    const size = Math.max(13 / q, fitSize(name, "numeral", 30, 64));
    const plate = textWidth(name, "numeral", size) > 68 ? textWidth(name, "numeral", size) + 12 : 0;
    const card = () => [
      B(-42, -112, 84, 112, 7, cream, ink),
      B(-36, -106, 72, 100, 3, FIELD, ink, 2.4),
      P([-27, -9, 9, 27].map((x) => quad(x, -12, 7, 7)).join(""), cream),
      T(0, -68, count, "numeral", 38, cream, "middle"),
      B(-36, -53, 72, 31, 0, tones.band, ink, 3),
      B(-34.5, -28, 69, 4.6, 0, tones.edge),
    ];
    const named = all(plate ? B(-plate / 2, -38.5 - size * 0.65, plate, size * 1.3, 4, tones.band, ink, 3) : null, T(0, -38.5 + size * 0.36, name, "numeral", size, ink, "middle"));
    const line = RAGGED.map((p) => p.join(" ")).join("L");
    const [top, bottom] = [`up${id}`, `low${id}`];
    return pictureAt(
      q,
      [-56, -136, 112, 140],
      ...(hot
        ? [
            clip(top, `M${line}L60 -140L-60 -140Z`),
            clip(bottom, `M${line}L60 10L-60 10Z`),
            G("translate(2 -9) rotate(7 0 -60)", createElement(Group, { clipPath: `url(#${top})` }, ...card()), P(`M${line}`, null, cream, 6), P(`M${line}`, null, ink, 3)),
            createElement(Group, { clipPath: `url(#${bottom})` }, ...card(), P(`M${RAGGED.map(([x, y]) => `${x} ${y + 3}`).join("L")}`, null, cream, 6)),
            P(`M${line}`, null, ink, 3),
          ]
        : card()),
      named,
    );
  },
};

