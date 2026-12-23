import { memo } from "react";
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Text as SvgText, TextPath } from "react-native-svg";
import { paint, type PersonTones } from "../colours";
import { FONT } from "../metrics";
import { f1 } from "../shapes";
import { BACK, band, BENT_MATRIX, BENT_MOUTH, BOWL, COLLAR, COLLAR_PARTS, COLLAR_TOP, CRESCENT, FLAME, GLINT, HEAT_SHAPES, heatScale, R, STUB } from "./geometry";

export const CHAR = "#27312F";
export const DEEP = "#151B1A";
export const FIRE = "#C4482F";
const GLINT_COLD = "#A3B5AD";

/** Light, middle, dark, top. */
export type CollarTones = readonly [string, string, string, string];
export const STEEL: CollarTones = ["#A9BDB4", "#6C837A", "#33433F", "#8AA096"];
export const WARM: CollarTones = ["#FFB08E", "#D2553F", "#7A2A22", "#F08A6A"];
export const HOT: CollarTones = [paint.cream, paint.amber, paint.coral, "#FFDF9A"];
export const BLACK: CollarTones = [paint.ink, paint.ink, paint.ink, paint.ink];
export const collarFor = (danger: number): CollarTones => (danger < 0.05 ? STEEL : danger < 0.45 ? WARM : HOT);
/** The hottest shape. An amber player gets a paler one, or their name would sink into the shell. */
export const hotTone = (tones: PersonTones): string => (tones.band === paint.amber ? "#FFDF9A" : paint.amber);

// All of these draw inside an <Svg> whose centre is the centre of the bomb. `id` keeps the clip paths of
// two bombs apart: on the web they share one page.

export function Shell({ id }: { id: string }) {
  return (
    <>
      <Defs>
        <ClipPath id={`shell${id}`}>
          <Circle r={R} />
        </ClipPath>
      </Defs>
      <Circle r={R} fill={DEEP} />
      <G clipPath={`url(#shell${id})`}>
        <Circle cx={-0.1 * R} cy={-0.13 * R} r={0.93 * R} fill={CHAR} />
      </G>
    </>
  );
}

/** The heat as it stood at one moment, for the pieces and the end shelf. The live one is three moving views. */
export function StillHeat({ id, danger, tones }: { id: string; danger: number; tones: PersonTones }) {
  const colours = [FIRE, paint.coral, hotTone(tones)];
  return (
    <G clipPath={`url(#shell${id})`}>
      {HEAT_SHAPES.map((d, i) => {
        const scale = (heatScale(danger, i as 0 | 1 | 2) * R) / 100;
        return scale > 0 ? (
          <G key={i} transform={`translate(${f1(COLLAR.x)} ${f1(COLLAR.y)}) scale(${scale.toFixed(3)})`}>
            <Path d={d} fill={colours[i]} />
          </G>
        ) : null;
      })}
    </G>
  );
}

/** Their name, on a belt in their colour. */
export function NameBand({ id, name, tones }: { id: string; name: string; tones: PersonTones }) {
  const b = band(name);
  return (
    <>
      <Defs>
        <ClipPath id={`band${id}`}>
          <Circle r={R} />
        </ClipPath>
        <Path id={`name${id}`} d={b.baseline} />
      </Defs>
      <G clipPath={`url(#band${id})`}>
        <Path d={b.area} fill={tones.band} />
        <Path d={b.lines} fill="none" stroke={paint.ink} strokeWidth={6} />
        <SvgText fontFamily={FONT.numeral} fontSize={b.fontSize} fill={paint.ink} textAnchor="middle">
          <TextPath href={`#name${id}`} startOffset="50%">
            {name}
          </TextPath>
        </SvgText>
        <Path d={CRESCENT} fill="#000" fillOpacity={0.4} fillRule="evenodd" />
      </G>
      <Circle r={R - 0.5} fill="none" stroke={paint.ink} strokeWidth={6} />
    </>
  );
}

export const Glint = ({ lit }: { lit: boolean }) => <Path d={GLINT} fill={lit ? paint.cream : GLINT_COLD} />;

export function Collar({ tones }: { tones: CollarTones }) {
  return (
    <G transform={`translate(${f1(COLLAR.x)} ${f1(COLLAR.y)}) rotate(${COLLAR.angle})`}>
      {COLLAR_PARTS.map((part) => (
        <G key={part.body} fill={paint.ink} stroke={paint.ink} strokeWidth={10} strokeLinejoin="round">
          <Path d={part.body} />
          <Ellipse cx={0} cy={part.top.y} rx={part.top.rx} ry={part.top.ry} />
        </G>
      ))}
      {COLLAR_PARTS.map((part) => (
        <G key={part.body}>
          <Path d={part.body} fill={tones[1]} />
          <Path d={part.light} fill={tones[0]} />
          <Path d={part.dark} fill={tones[2]} />
          <Ellipse cx={0} cy={part.top.y} rx={part.top.rx} ry={part.top.ry} fill={tones[3]} />
          {part.seat ? <Ellipse cx={0} cy={part.seat.y} rx={part.seat.rx} ry={part.seat.ry} fill={tones[2]} /> : null}
        </G>
      ))}
      <Ellipse cx={0} cy={COLLAR_TOP} rx={COLLAR.hole[0]} ry={COLLAR.hole[1]} fill={paint.ink} />
    </G>
  );
}

/** A bomb of the end shelf: one per player, their count on the shell, the hottest still hot. */
export const MiniBomb = memo(function MiniBomb({ name, tones, radius, count, hot, id }: { name: string; tones: PersonTones; radius: number; count: string; hot: boolean; id: string }) {
  const k = radius / R;
  return (
    <Svg width={368 * k} height={410 * k} viewBox="-184 -232 368 410">
      <Shell id={id} />
      {hot ? <StillHeat id={id} danger={1} tones={tones} /> : null}
      <NameBand id={id} name={name} tones={tones} />
      <Glint lit={hot} />
      <Collar tones={hot ? HOT : STEEL} />
      <SvgText x={-14} y={-52} fontFamily={FONT.numeral} fontSize={104} textAnchor="middle" fill={hot ? paint.ink : paint.cream}>
        {count}
      </SvgText>
    </Svg>
  );
});

/** What is left: the bottom of the shell, open towards us, still burning inside. Box -200 -200 400 400. */
export const Bowl = memo(function Bowl({ tones, size }: { tones: PersonTones; size: number }) {
  const b = band("a");
  const back = `M${BACK.map((p) => p.join(" ")).join("L")}`;
  return (
    <Svg width={size} height={size} viewBox="-200 -200 400 400">
      <Defs>
        <ClipPath id="bowlBody">
          <Path d={BOWL.body} />
        </ClipPath>
        <ClipPath id="bowlInside">
          <Path d={BOWL.inside} />
        </ClipPath>
      </Defs>
      <Path d={BOWL.inside} fill={paint.ink} stroke={paint.ink} strokeWidth={13} strokeLinejoin="round" />
      <Path d={BOWL.inside} fill="#5E1F1A" />
      <G clipPath="url(#bowlInside)">
        <Path d={back} fill="none" stroke={FIRE} strokeWidth={40} strokeLinejoin="round" />
        <Path d={back} fill="none" stroke={paint.amber} strokeWidth={15} strokeLinejoin="round" />
      </G>
      <G transform="translate(20 34) scale(.86)">
        <Path d={FLAME[0]} fill={paint.coral} stroke={paint.ink} strokeWidth={8} strokeLinejoin="round" />
        <Path d={FLAME[1]} fill={paint.amber} />
        <G transform="translate(0 -26)">
          <Path d={FLAME[2]} fill={paint.cream} />
        </G>
      </G>
      <G transform="translate(5 -10)">
        <Path d={BOWL.edge} fill="none" stroke={paint.ink} strokeWidth={13} strokeLinejoin="round" />
      </G>
      <Path d={BOWL.rim} fill="#FFDF9A" stroke="#FFDF9A" strokeWidth={1} />
      <Path d={BOWL.body} fill={paint.ink} stroke={paint.ink} strokeWidth={13} strokeLinejoin="round" />
      <G clipPath="url(#bowlBody)">
        <Circle r={R} fill={DEEP} />
        <Circle cx={-0.1 * R} cy={-0.13 * R} r={0.93 * R} fill={CHAR} />
        <Path d={b.area} fill={tones.band} />
        <Path d={b.lines} fill="none" stroke={paint.ink} strokeWidth={6} />
        <Path d={BOWL.edge} fill="none" stroke={paint.coral} strokeWidth={54} strokeLinejoin="round" />
        <Path d={BOWL.edge} fill="none" stroke={hotTone(tones)} strokeWidth={25} strokeLinejoin="round" />
        <Path d={CRESCENT} fill="#000" fillOpacity={0.34} fillRule="evenodd" />
        {BOWL.cracks.map((d) => (
          <Path key={d} d={d} fill={paint.ink} />
        ))}
      </G>
      <Path d={BOWL.body} fill="none" stroke={paint.ink} strokeWidth={9} strokeLinejoin="round" />
    </Svg>
  );
});

/** The collar, tipped over, the burnt end of the rope hanging out of it. Box -120 -170 240 240. */
export const Neck = memo(function Neck({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="-120 -170 240 240">
      <G transform={`matrix(${BENT_MATRIX.map((n) => n.toFixed(4)).join(" ")})`}>
        <Collar tones={HOT} />
      </G>
      <G transform={`translate(${f1(BENT_MOUTH[0])} ${f1(BENT_MOUTH[1])}) rotate(-6)`} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <Path d={STUB.rope} stroke={paint.ink} strokeWidth={25} />
        <Path d={STUB.rope} stroke="#F2C6A0" strokeWidth={15} />
        <Path d={STUB.strands} stroke="#A3683B" strokeWidth={4} />
        <Path d={STUB.char} stroke={paint.ink} strokeWidth={20} />
        <Path d={STUB.frays} stroke={paint.ink} strokeWidth={6.5} />
        <Path d={STUB.embers} stroke={paint.coral} strokeWidth={4.5} />
      </G>
    </Svg>
  );
});
