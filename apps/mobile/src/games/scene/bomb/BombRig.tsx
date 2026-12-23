import { memo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedProps, useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Ellipse, G, Path, Text as SvgText } from "react-native-svg";
import { paint, type PersonTones } from "../colours";
import { FONT, textWidth } from "../metrics";
import { f1, lerp, seg, star, tagShape } from "../shapes";
import { Collar, FIRE, Glint, HOT, hotTone, NameBand, Shell, STEEL, WARM, type CollarTones } from "./BombArt";
import { BOX, COLLAR, COLLAR_BOX, cracks, HEAT_SHAPES, heatScale, R, type Fracture } from "./geometry";
import { ropeTip, type BombLayout } from "./layout";
import { bitAt, burnPose, burnt, lightPose, mouthShift, nextPose, nextRoll, rollIn, rollOut, settlePose, sparkBirth, TIMES, type Pose, type Roll } from "./motion";
import type { BombMotion } from "./useBombMotion";

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface Props {
  slot: 0 | 1;
  motion: BombMotion;
  layout: BombLayout;
  name: string;
  tones: PersonTones;
  cut: Fracture;
  /** Open segments of the cracks, -1 for none. */
  crack: number;
  /** "En pause", then 2, 1. */
  word: string | null;
  calm: boolean;
  reduce: boolean;
}

interface RigState {
  opacity: number;
  x: number;
  roll: number;
  sx: number;
  sy: number;
  rot: number;
  dx: number;
  dy: number;
  tag: number;
  cord: number;
  offX: number;
  offY: number;
  tipX: number;
  tipY: number;
  spark: number;
}

/**
 * One bomb with its rope, its tag and its spark. There are two: one rolls out while the other rolls in,
 * and the second is always ready with the next name on it. Each part is a view moved on the UI thread;
 * the drawings themselves never change, except the rope that burns.
 */
export const BombRig = memo(function BombRig({ slot, motion: m, layout, name, tones, cut, crack, word, calm, reduce }: Props) {
  const { width, cx, cy, k, radius, low, rope, tag, scale } = layout;
  const points = rope.points;
  const ropeLength = rope.length;
  const [mouthX, mouthY] = layout.mouth;
  const { x: tagX, y: tagY, width: tagWidth, height: tagHeight } = tag;

  const rig = useDerivedValue<RigState>(() => {
    const front = m.front.value === slot;
    const passing = m.pass.value < TIMES.pass;
    // Once the last round is on its way out, this bomb is already the next one.
    const boom = m.leave.value >= 0 ? -1 : m.boom.value;
    const lit = m.light.value >= 0;
    const tip = ropeTip(points, ropeLength * (1 - burnt(m.danger.value, lit, boom)));
    let roll: Roll = { x: 0, rot: 0, opacity: 1, lag: 0 };
    let pose: Pose = { sx: 1, sy: 1, rot: 0, dx: 0, dy: 0, tag: 0, cord: 0 };
    let spark = 0;
    if (!front) {
      roll = passing ? rollOut(m.pass.value, { calm, width }) : { x: -width * 2, rot: 0, opacity: 0, lag: 0 };
      spark = passing ? 1 : 0;
    } else {
      const lighting = lit && m.light.value < TIMES.light;
      if (boom >= 0) {
        // The black bomb of the held frame covers this one (BombBoom.tsx), then nothing of it stays.
        const s = !calm && boom >= TIMES.hold ? 1.1 : 1;
        pose = { sx: s, sy: s, rot: 0, dx: 0, dy: 0, tag: 0, cord: 0 };
        roll = { x: 0, rot: 0, opacity: calm ? 1 - seg(boom, 0, TIMES.fade) : boom < TIMES.burst ? 1 : 0, lag: 0 };
        spark = calm ? 0.9 : boom < TIMES.hold ? 1.25 : 0;
      } else if (m.paused.value) {
        spark = 0.55;
      } else if (lighting) {
        if (!calm) pose = lightPose(m.light.value);
        spark = calm ? 1 : sparkBirth(m.light.value);
      } else if (lit) {
        pose = burnPose({
          calm,
          reduce,
          width,
          cx,
          radius,
          k,
          low,
          danger: m.danger.value,
          burning: true,
          tick: m.tick.value,
          lean: m.lean.value,
          step: m.step.value,
          now: m.now.value,
          arm: Math.hypot(tip.x - mouthX, tip.y - mouthY),
        });
        spark = reduce ? 0.95 : (0.86 + 0.14 * m.danger.value) * (1 + (calm ? 0 : 0.32 * Math.exp(-m.tick.value / 70)));
      } else if (m.arrival.value === 2) {
        roll = nextRoll(m.enter.value, { calm, reduce, width, radius });
        if (!calm) pose = nextPose(m.enter.value);
      } else if (!calm) pose = settlePose(m.enter.value);
      if (passing && boom < 0) roll = rollIn(m.pass.value, { calm, reduce, width });
    }
    if (front && !calm && m.press.value < 90) {
      const s = 1 - 0.03 * Math.sin((Math.PI * m.press.value) / 90);
      pose = { ...pose, sx: pose.sx * s, sy: pose.sy * s };
    }
    const off = mouthShift(pose, k);
    return {
      opacity: roll.opacity,
      x: roll.x,
      roll: roll.rot,
      sx: pose.sx,
      sy: pose.sy,
      rot: pose.rot,
      dx: pose.dx,
      dy: pose.dy,
      tag: -1.6 + pose.tag + roll.lag,
      cord: pose.cord + roll.lag * 0.4,
      offX: off.x,
      offY: off.y,
      tipX: tip.x,
      tipY: tip.y,
      spark: spark * Math.min(1, scale),
    };
  });

  const moved = useAnimatedStyle(() => ({ opacity: rig.value.opacity, transform: [{ translateX: rig.value.x }] }));
  const rolled = useAnimatedStyle(() => ({ transform: [{ rotate: `${rig.value.roll}deg` }] }));
  const posed = useAnimatedStyle(() => ({ transform: [{ translateX: rig.value.dx }, { translateY: rig.value.dy }, { rotate: `${rig.value.rot}deg` }, { scaleX: rig.value.sx }, { scaleY: rig.value.sy }] }));
  // The tag hangs from the collar: it follows its height, so the rope never comes down on the words.
  const swung = useAnimatedStyle(() => ({ transform: [{ translateY: rig.value.offY * 0.9 }, { rotate: `${rig.value.tag}deg` }] }));
  const threaded = useAnimatedStyle(() => ({ transform: [{ translateY: rig.value.offY * 0.9 }] }));
  const corded = useAnimatedStyle(() => ({ transform: [{ translateX: rig.value.offX }, { translateY: rig.value.offY }, { rotate: `${rig.value.cord}deg` }] }));

  const eyelet = { x: tagWidth - 20 * scale, y: tagHeight * 0.5 };
  const from = { x: tagX + eyelet.x, y: tagY + eyelet.y };
  const to = { x: cx + (COLLAR.x - 0.3 * R) * k, y: cy + (COLLAR.y - 0.02 * R) * k };
  const thread = { x: Math.min(from.x, to.x) - 10, y: Math.min(from.y, to.y) - 10, w: Math.abs(from.x - to.x) + 60, h: Math.abs(from.y - to.y) + 30 };
  const threadPath = `M${f1(from.x)} ${f1(from.y)}Q${f1(from.x + 16)} ${f1(lerp(from.y, to.y, 0.5))} ${f1(to.x + 18 * k)} ${f1(to.y + 6)}`;
  const side = BOX * k;
  const id = `Rig${slot}`;

  return (
    <Animated.View style={[StyleSheet.absoluteFill, moved]} pointerEvents="none">
      <Svg style={{ position: "absolute", left: cx - 160 * k, top: layout.base - 32 }} width={340 * k} height={40} viewBox={`${-160 * k} -20 ${340 * k} 40`}>
        <Ellipse cx={18 * k} cy={4} rx={150 * k} ry={13} fill={tones.shade} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: `${cx}px ${cy}px` }, rolled]}>
        <Animated.View style={[{ position: "absolute", left: tagX, top: tagY, width: tagWidth, height: tagHeight, transformOrigin: `${eyelet.x}px ${eyelet.y}px` }, swung]}>
          <Tag layout={layout} eyelet={eyelet} />
        </Animated.View>
        <Animated.View style={[{ position: "absolute", left: thread.x, top: thread.y }, threaded]}>
          <Svg width={thread.w} height={thread.h} viewBox={`${thread.x} ${thread.y} ${thread.w} ${thread.h}`}>
            <Path d={threadPath} fill="none" stroke={paint.ink} strokeWidth={7} strokeLinecap="round" />
            <Path d={threadPath} fill="none" stroke={paint.coral} strokeWidth={3} strokeLinecap="round" />
          </Svg>
        </Animated.View>
        <Animated.View style={[{ position: "absolute", left: cx - side / 2, top: cy - side / 2, width: side, height: side, transformOrigin: `50% ${side / 2 + radius}px` }, posed]}>
          <Layer side={side}>
            <Shell id={id} />
          </Layer>
          <Heat danger={m.danger} k={k} tones={tones} />
          <Belt side={side} id={id} name={name} tones={tones} />
          <LitGlint danger={m.danger} side={side} />
          {crack >= 0 ? (
            <Layer side={side}>
              <Path d={cracks(cut, crack, 1)} fill={paint.ink} stroke={paint.ink} strokeWidth={5} strokeLinejoin="round" />
              <Path d={cracks(cut, crack, 0.5)} fill={paint.amber} />
            </Layer>
          ) : null}
          <CollarStage k={k} tones={STEEL} />
          <CollarStage k={k} tones={WARM} danger={m.danger} from={0.03} />
          <CollarStage k={k} tones={HOT} danger={m.danger} from={0.42} />
          {word ? <ShellWord side={side} word={word} /> : null}
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: `${mouthX}px ${mouthY}px` }, corded]}>
          <BurningRope motion={m} layout={layout} />
          <Spark rig={rig} now={m.now} still={reduce} />
          {reduce ? null : [0, 1, 2, 3, 4, 5].map((i) => <Bit key={i} index={i} rig={rig} motion={m} />)}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
});

function Layer({ side, children }: { side: number; children: React.ReactNode }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width={side} height={side} viewBox={`${-BOX / 2} ${-BOX / 2} ${BOX} ${BOX}`}>
      {children}
    </Svg>
  );
}

const Belt = memo(function Belt({ side, id, name, tones }: { side: number; id: string; name: string; tones: PersonTones }) {
  return (
    <Layer side={side}>
      <NameBand id={id} name={name} tones={tones} />
      <Glint lit={false} />
    </Layer>
  );
});

function LitGlint({ danger, side }: { danger: SharedValue<number>; side: number }) {
  const style = useAnimatedStyle(() => ({ opacity: danger.value > 0.42 ? 1 : 0 }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Layer side={side}>
        <Glint lit />
      </Layer>
    </Animated.View>
  );
}

function CollarStage({ k, tones, danger, from = 0 }: { k: number; tones: CollarTones; danger?: SharedValue<number>; from?: number }) {
  const style = useAnimatedStyle(() => ({ opacity: danger ? seg(danger.value, from, from + 0.05) : 1 }));
  const { x, y, w, h } = COLLAR_BOX;
  return (
    <Animated.View style={[{ position: "absolute", left: (BOX / 2 + x) * k, top: (BOX / 2 + y) * k }, style]}>
      <Svg width={w * k} height={h * k} viewBox={`${x} ${y} ${w} ${h}`}>
        <Collar tones={tones} />
      </Svg>
    </Animated.View>
  );
}

/** Drawn at 1.2 times the shell and scaled from there: sharp when small, light when it fills the bomb. */
const HEAT_DRAWN = 1.2;
const HEAT_BOX = 108;

const Heat = memo(function Heat({ danger, k, tones }: { danger: SharedValue<number>; k: number; tones: PersonTones }) {
  const r = R * k;
  const colours = [FIRE, paint.coral, hotTone(tones)] as const;
  return (
    <View style={{ position: "absolute", left: (BOX / 2 - R) * k, top: (BOX / 2 - R) * k, width: 2 * r, height: 2 * r, borderRadius: r, overflow: "hidden" }}>
      {HEAT_SHAPES.map((d, i) => (
        <HeatShape key={i} danger={danger} index={i as 0 | 1 | 2} d={d} colour={colours[i]!} x={(R + COLLAR.x) * k} y={(R + COLLAR.y) * k} radius={r * HEAT_DRAWN} />
      ))}
    </View>
  );
});

function HeatShape({ danger, index, d, colour, x, y, radius }: { danger: SharedValue<number>; index: 0 | 1 | 2; d: string; colour: string; x: number; y: number; radius: number }) {
  const style = useAnimatedStyle(() => {
    const scale = heatScale(danger.value, index) / HEAT_DRAWN;
    return { opacity: scale > 0 ? 1 : 0, transform: [{ scale: Math.max(0.01, scale) }] };
  });
  const side = (2 * radius * HEAT_BOX) / 100;
  return (
    <Animated.View style={[{ position: "absolute", left: x - side / 2, top: y - side / 2 }, style]}>
      <Svg width={side} height={side} viewBox={`${-HEAT_BOX} ${-HEAT_BOX} ${2 * HEAT_BOX} ${2 * HEAT_BOX}`}>
        <Path d={d} fill={colour} />
      </Svg>
    </Animated.View>
  );
}

/** On the upper shell, where the heat is: the card with the words stays readable through a pause. */
function ShellWord({ side, word }: { side: number; word: string }) {
  const size = word.length < 2 ? 136 : Math.min(62, 196 / textWidth(word, "numeral", 1));
  const text = { x: -38, y: -90 + size * 0.36, fontFamily: FONT.numeral, fontSize: size, textAnchor: "middle" } as const;
  return (
    <Layer side={side}>
      {/* The outline apart, under the letters: react-native-svg has no paint-order. */}
      <SvgText {...text} fill={paint.ink} stroke={paint.ink} strokeWidth={16} strokeLinejoin="round">
        {word}
      </SvgText>
      <SvgText {...text} fill={paint.cream}>
        {word}
      </SvgText>
    </Layer>
  );
}

export const Tag = memo(function Tag({ layout, eyelet }: { layout: BombLayout; eyelet: { x: number; y: number } }) {
  const { tag, scale } = layout;
  const shape = tagShape(tag.width, tag.height);
  return (
    <>
      <Svg style={styles.tag} width={tag.width + 12} height={tag.height + 14} viewBox={`-4 -4 ${tag.width + 12} ${tag.height + 14}`}>
        <G transform="translate(3 6)">
          <Path d={shape} fill={paint.ink} stroke={paint.ink} strokeWidth={5} strokeLinejoin="round" />
        </G>
        <Path d={shape} fill={paint.cream} stroke={paint.ink} strokeWidth={5} strokeLinejoin="round" />
        <Circle cx={eyelet.x} cy={eyelet.y} r={9} fill={paint.coral} stroke={paint.ink} strokeWidth={3} />
        <Circle cx={eyelet.x} cy={eyelet.y} r={3.6} fill={paint.ink} />
        {tag.lines.map((line, i) => (
          <SvgText key={line + String(i)} x={tag.padding} y={11 * scale + tag.size * (0.92 + i * 1.08)} fontFamily={FONT.title} fontSize={tag.size} fill={paint.ink}>
            {line}
          </SvgText>
        ))}
        {tag.ruleLines.map((line, i) => (
          <SvgText key={line + String(i)} x={tag.padding} y={11 * scale + tag.lines.length * tag.size * 1.08 + 5 + tag.ruleSize * (0.95 + i * 1.2)} fontFamily={FONT.body} fontSize={tag.ruleSize} fill="#3A4541">
            {line}
          </SvgText>
        ))}
      </Svg>
    </>
  );
});

const BurningRope = memo(function BurningRope({ motion: m, layout }: { motion: BombMotion; layout: BombLayout }) {
  const { path, length, strands, box, points } = layout.rope;
  const left = useDerivedValue(() => Math.round(length * (1 - burnt(m.danger.value, m.light.value >= 0, m.boom.value))));
  const whole = useDerivedValue(() => Math.max(0, Math.floor((left.value - 11) / 7)));
  const dash = useAnimatedProps(() => ({ strokeDashoffset: length - left.value }));
  const twist = useAnimatedProps(() => ({ d: whole.value > 0 ? strands.slice(0, whole.value).join("") : "M0 0" }));
  const fray = useAnimatedStyle(() => ({ opacity: left.value >= length ? 1 : 0 }));
  const n = points.length;
  const [ex, ey] = [points[n - 2] ?? 0, points[n - 1] ?? 0];
  const threads = `M${f1(ex + 2)} ${f1(ey)}L${f1(ex - 11)} ${f1(ey - 8)}M${f1(ex + 2)} ${f1(ey)}L${f1(ex - 15)} ${f1(ey)}M${f1(ex + 2)} ${f1(ey)}L${f1(ex - 11)} ${f1(ey + 8)}`;
  return (
    <>
      <Svg style={{ position: "absolute", left: box.x, top: box.y }} width={box.w} height={box.h} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}>
        <AnimatedPath d={path} fill="none" stroke={paint.ink} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={[length, length]} animatedProps={dash} />
        <AnimatedPath d={path} fill="none" stroke="#F2C6A0" strokeWidth={11.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={[length, length]} animatedProps={dash} />
        <AnimatedPath fill="none" stroke="#A3683B" strokeWidth={2.8} strokeLinecap="round" animatedProps={twist} />
      </Svg>
      <Animated.View style={[{ position: "absolute", left: ex - 24, top: ey - 18 }, fray]}>
        <Svg width={36} height={36} viewBox={`${ex - 24} ${ey - 18} 36 36`}>
          <Path d={threads} stroke={paint.ink} strokeWidth={8} strokeLinecap="round" fill="none" />
          <Path d={threads} stroke="#F2C6A0" strokeWidth={3.4} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    </>
  );
});

/** Three star drawings swapped every 80 ms: outline, amber, cream. */
const SPARKS = [5, 23, 42].map((seed) => {
  const outer = star({ cx: 0, cy: 0, spikes: 9, inner: 13, outer: 27, jitter: 0.4, seed });
  return { outer, inner: star({ cx: 0, cy: 0, spikes: 7, inner: 7, outer: 15, jitter: 0.4, seed: seed + 1 }) };
});

function Spark({ rig, now, still }: { rig: SharedValue<RigState>; now: SharedValue<number>; still: boolean }) {
  const place = useAnimatedStyle(() => ({
    opacity: rig.value.spark > 0 ? 1 : 0,
    transform: [{ translateX: rig.value.tipX }, { translateY: rig.value.tipY }, { rotate: `${still ? 0 : (Math.floor(now.value / 80) * 37) % 60}deg` }, { scale: Math.max(0.01, rig.value.spark) }],
  }));
  return (
    <Animated.View style={[styles.spark, place]}>
      {SPARKS.map((shape, i) => (
        <SparkFrame key={shape.outer} index={i} now={now} still={still} {...shape} />
      ))}
    </Animated.View>
  );
}

function SparkFrame({ index, now, still, outer, inner }: { index: number; now: SharedValue<number>; still: boolean; outer: string; inner: string }) {
  const style = useAnimatedStyle(() => ({ opacity: (still ? 0 : Math.floor(now.value / 80) % 3) === index ? 1 : 0 }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={96} height={96} viewBox="-48 -48 96 96">
        <Path d={outer} fill={paint.ink} stroke={paint.ink} strokeWidth={7} strokeLinejoin="round" />
        <Path d={outer} fill={paint.amber} />
        <Path d={inner} fill={paint.cream} />
      </Svg>
    </Animated.View>
  );
}

function Bit({ index, rig, motion: m }: { index: number; rig: SharedValue<RigState>; motion: BombMotion }) {
  const style = useAnimatedStyle(() => {
    const on = rig.value.spark > 0.6 && m.boom.value < 0 && !m.paused.value && (m.light.value > 120 || m.light.value >= TIMES.light);
    if (!on) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: "0deg" }, { scale: 1 }] };
    const b = bitAt(m.now.value, index);
    return { opacity: b.opacity, transform: [{ translateX: rig.value.tipX + b.x }, { translateY: rig.value.tipY + b.y }, { rotate: `${b.rot}deg` }, { scale: b.scale }] };
  });
  return (
    <Animated.View style={[styles.bit, style]}>
      <Svg width={14} height={14} viewBox="-7 -7 14 14">
        <Path d="M-6 -2.2L6 0L-6 2.6Z" fill={index % 2 ? paint.cream : paint.amber} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tag: { position: "absolute", left: -4, top: -4 },
  spark: { position: "absolute", left: -48, top: -48, width: 96, height: 96 },
  bit: { position: "absolute", left: -7, top: -7 },
});
