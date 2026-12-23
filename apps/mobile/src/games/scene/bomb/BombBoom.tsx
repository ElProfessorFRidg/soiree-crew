import { memo, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import Svg, { Circle, ClipPath, Defs, G, Path, Text as SvgText } from "react-native-svg";
import { paint, personTones, type PersonTones } from "../colours";
import { FONT } from "../metrics";
import { f1, polyline, rad, seeded, seg, star, sweep, type Point, type StarSpec } from "../shapes";
import type { Payer } from "../../ui/penalties";
import { PayerSlip } from "../PayerSlip";
import { BLACK, Bowl, CHAR, Collar, collarFor, FIRE, Glint, NameBand, Neck, Shell, StillHeat } from "./BombArt";
import { Tag } from "./BombRig";
import { R, type Fracture } from "./geometry";
import { boomLayout, type BombLayout, type BoomLayout } from "./layout";
import { bowlAt, burstScale, burstShake, leaveEdge, nameDrop, neckAt, PIECE_FLIGHTS, pieceAt, shardAt, shoutScale, slipLanding, TIMES, tornTagAt, type Flight, type Shard } from "./motion";
import type { BombMotion } from "./useBombMotion";

interface Shared {
  motion: BombMotion;
  layout: BombLayout;
  calm: boolean;
  reduce: boolean;
}

/** What is on screen leaves in 150 ms, pushed out by the bomb that rolls in; a fade when nothing may move. */
function useExit({ motion: m, layout, calm, reduce }: Shared, tilt: number) {
  const { width, radius, cx } = layout;
  return useAnimatedStyle(() => {
    const shown = !calm ? 1 : reduce ? seg(m.boom.value, 0, TIMES.fade) : 1;
    if (m.leave.value < 0) return { opacity: shown, transform: [{ translateX: 0 }, { rotate: "0deg" }] };
    const u = seg(m.leave.value, 0, TIMES.leave);
    if (calm) return { opacity: 1 - u, transform: [{ translateX: 0 }, { rotate: "0deg" }] };
    const x = Math.max(0, leaveEdge(m.leave.value, { width, radius, cx }) - 14) * 1.04;
    return { opacity: u >= 1 ? 0 : 1, transform: [{ translateX: x }, { rotate: `${tilt * u}deg` }] };
  });
}

/**
 * Behind everything: the amber wall of the held frame, then three bursts that open one after the other and stay.
 * Four drawings as big as the screen, so it is mounted while the fuse burns, unseen: the blast itself has nothing to draw.
 */
const Back = memo(function Back(shared: Shared) {
  const { motion: m, layout, calm, reduce } = shared;
  const { width, height, head, boomBase, cx, cy, radius } = layout;
  const tall = boomBase + 8;
  const room = boomBase - head;
  const centre: Point = [width / 2, head + room * 0.44];
  const reach = Math.max(width, height);
  const bursts = useMemo((): Burst[] => {
    const at = { cx: centre[0], cy: centre[1] };
    return [
      { spec: { ...at, spikes: 13, inner: reach * 0.74, outer: reach * 1.3, jitter: 0.2, seed: 5 }, fill: "#E25A42" },
      { spec: { ...at, spikes: 14, inner: reach * 0.4, outer: reach * 0.72, jitter: 0.4, seed: 9, stretchX: 0.92 }, fill: paint.amber },
      { spec: { ...at, spikes: 16, inner: reach * 0.345, outer: reach * 0.5, jitter: 0.35, seed: 21, stretchX: 0.8, stretchY: 1.02 }, fill: paint.cream },
    ];
  }, [centre[0], centre[1], reach]);
  // The burst is wiped behind the bomb that rolls in: a window that slides, its content held still inside.
  const window = useAnimatedStyle(() => {
    if (m.boom.value < 0) return { opacity: 0, transform: [{ translateX: 0 }] };
    if (m.leave.value < 0) return { opacity: calm && reduce ? seg(m.boom.value, 0, TIMES.fade) : 1, transform: [{ translateX: 0 }] };
    if (calm) return { opacity: 1 - seg(m.leave.value, 0, TIMES.leave), transform: [{ translateX: 0 }] };
    const x = Math.max(0, Math.min(width, leaveEdge(m.leave.value, { width, radius, cx }) - radius * 0.5));
    return { opacity: m.leave.value >= TIMES.leave ? 0 : 1, transform: [{ translateX: x }] };
  });
  const content = useAnimatedStyle(() => {
    const x = m.leave.value < 0 || calm ? 0 : Math.max(0, Math.min(width, leaveEdge(m.leave.value, { width, radius, cx }) - radius * 0.5));
    const shake = calm ? { x: 0, y: 0 } : burstShake(m.boom.value);
    return { transform: [{ translateX: shake.x - x }, { translateY: shake.y }] };
  });
  const held = useAnimatedStyle(() => ({ opacity: !calm && m.boom.value >= TIMES.hold && m.boom.value < TIMES.burst + 140 && m.leave.value < 0 ? 1 : 0 }));
  return (
    <View style={[StyleSheet.absoluteFill, { height: tall }]} pointerEvents="none">
      {calm ? null : (
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: paint.amber }, held]}>
          <Svg width={width} height={tall}>
            <Path d={star({ cx, cy, spikes: 18, inner: radius * 1.12, outer: radius * 1.5, jitter: 0.3, seed: 4 })} fill={paint.cream} />
          </Svg>
        </Animated.View>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, styles.clip, window]}>
        <Animated.View style={[StyleSheet.absoluteFill, content]}>
          {bursts.map((burst, i) => (
            <BurstLayer key={burst.fill} index={i} burst={burst} width={width} height={tall} from={[cx, cy]} motion={m} calm={calm} />
          ))}
        </Animated.View>
      </Animated.View>
    </View>
  );
});

interface Burst {
  spec: StarSpec;
  fill: string;
}

/** Side of the small copy that grows. */
const SPRITE = 300;

/**
 * A star several screens wide would be cut by the edges of its own drawing while it grows. So a small whole
 * copy does the growing, and the sharp one, cut to the screen, takes its place when it stops.
 */
function BurstLayer({ index, burst: { spec, fill }, width, height, from, motion: m, calm }: { index: number; burst: Burst; width: number; height: number; from: Point; motion: BombMotion; calm: boolean }) {
  const [cx, cy] = from;
  const { cx: sx, cy: sy, outer } = spec;
  const half = outer * 1.3;
  const drawn = SPRITE / (2 * half);
  const sprite = useMemo(() => star({ ...spec, cx: 0, cy: 0 }), [spec]);
  const whole = useMemo(() => star(spec), [spec]);
  const growing = useAnimatedStyle(() => {
    const scale = calm ? 1 : burstScale(m.boom.value, index);
    return { opacity: scale > 0 && scale < 1 ? 1 : 0, transform: [{ translateX: cx + scale * (sx - cx) }, { translateY: cy + scale * (sy - cy) }, { scale: Math.max(0.01, scale / drawn) }] };
  });
  const still = useAnimatedStyle(() => ({ opacity: calm || burstScale(m.boom.value, index) >= 1 ? 1 : 0 }));
  return (
    <>
      {calm ? null : (
        <Animated.View style={[styles.sprite, growing]}>
          <Svg width={SPRITE} height={SPRITE} viewBox={`${-half} ${-half} ${2 * half} ${2 * half}`}>
            <Path d={sprite} fill={fill} />
          </Svg>
        </Animated.View>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, still]}>
        <Svg width={width} height={height}>
          <Path d={whole} fill={fill} />
        </Svg>
      </Animated.View>
    </>
  );
}

/** The held frame: 80 ms of a black bomb with white-hot cracks. */
const BlackBomb = memo(function BlackBomb({ motion: m, layout, cut }: Omit<Shared, "calm" | "reduce"> & { cut: Fracture }) {
  const { cx, cy, k, radius } = layout;
  const side = 500 * k;
  const style = useAnimatedStyle(() => ({ opacity: m.boom.value >= TIMES.hold && m.boom.value < TIMES.burst ? 1 : 0 }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: cx - side / 2, top: cy - side / 2, transformOrigin: `50% ${side / 2 + radius}px`, transform: [{ scale: 1.1 }] }, style]}>
      <Svg width={side} height={side} viewBox="-250 -250 500 500">
        <Circle r={R} fill={paint.ink} stroke={paint.ink} strokeWidth={6} />
        <Collar tones={BLACK} />
        <Path d={[...cut.spokes, ...cut.sides].map((line) => polyline(line)).join("")} fill="none" stroke={paint.cream} strokeWidth={9} />
      </Svg>
    </Animated.View>
  );
});

/** The bowl, out of the smoke. */
function Wreck({ place, tones, ...shared }: Shared & { place: NonNullable<BoomLayout["bowl"]>; tones: PersonTones }) {
  const { motion: m, layout, calm } = shared;
  const room = layout.boomBase - layout.head;
  const [dx, dy] = [layout.cx - place.x, layout.cy - place.y];
  const style = useAnimatedStyle(() => {
    const b = bowlAt(calm ? TIMES.boom : m.boom.value, dx, dy, room);
    const rolling = calm || m.leave.value < 0 ? 0 : 95 * seg(m.leave.value, 0, TIMES.leave);
    return { opacity: b.opacity, transform: [{ translateX: b.x }, { translateY: b.y }, { rotate: `${b.rot + rolling}deg` }, { scaleX: b.sx }, { scaleY: b.sy }] };
  });
  const exit = useExit(shared, 4);
  const size = 400 * place.k;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, exit]} pointerEvents="none">
      <Animated.View style={[{ position: "absolute", left: place.x - size / 2, top: place.y - size / 2, transformOrigin: `50% ${(200 + R) * place.k}px` }, style]}>
        <Bowl tones={tones} size={size} />
      </Animated.View>
    </Animated.View>
  );
}

function LooseNeck({ place, ...shared }: Shared & { place: NonNullable<BoomLayout["neck"]> }) {
  const { motion: m, layout, calm } = shared;
  const room = layout.boomBase - layout.head;
  const [dx, dy] = [layout.cx - place.x, layout.cy - place.y];
  const style = useAnimatedStyle(() => {
    const n = neckAt(calm ? TIMES.boom : m.boom.value, dx, dy, room);
    return { opacity: n.opacity, transform: [{ translateX: n.x }, { translateY: n.y }, { rotate: `${n.rot}deg` }, { scale: n.scale }] };
  });
  const exit = useExit(shared, 9);
  const size = 240 * place.k;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, exit]} pointerEvents="none">
      <Animated.View style={[{ position: "absolute", left: place.x - 120 * place.k, top: place.y - 170 * place.k, transformOrigin: `50% ${150 * place.k}px` }, style]}>
        <Neck size={size} />
      </Animated.View>
    </Animated.View>
  );
}

/** "Boum", then on whom. */
function Verdict({ place, shout, name, ...shared }: Shared & { place: BoomLayout; shout: string; name: string }) {
  const { motion: m, layout, calm } = shared;
  const first = useAnimatedStyle(() => ({ opacity: calm || m.boom.value >= 290 ? 1 : 0, transform: [{ scale: calm ? 1 : shoutScale(m.boom.value) }] }));
  const second = useAnimatedStyle(() => {
    const drop = nameDrop(calm ? TIMES.boom : m.boom.value);
    return { opacity: drop.opacity, transform: [{ translateY: drop.y }] };
  });
  const exit = useExit(shared, -3);
  const line = (text: string, spot: { size: number; baseline: number }) => (
    <Svg width={layout.width} height={spot.size * 1.3}>
      <SvgText x={layout.width / 2} y={spot.size} fontFamily={FONT.numeral} fontSize={spot.size} textAnchor="middle" fill={paint.ink}>
        {text}
      </SvgText>
    </Svg>
  );
  return (
    <Animated.View style={[StyleSheet.absoluteFill, exit]} pointerEvents="none">
      <Animated.View style={[{ position: "absolute", left: 0, top: place.shout.baseline - place.shout.size }, first]}>{line(shout, place.shout)}</Animated.View>
      <Animated.View style={[{ position: "absolute", left: 0, top: place.name.baseline - place.name.size }, second]}>{line(name, place.name)}</Animated.View>
    </Animated.View>
  );
}

/** Where the slip lands: 14 px above the dock. */
function SlipLanding({ children, ...shared }: Shared & { children: ReactNode }) {
  const { motion: m, layout, calm } = shared;
  const style = useAnimatedStyle(() => {
    const s = slipLanding(calm ? TIMES.boom : m.boom.value);
    return { opacity: s.opacity, transform: [{ translateY: s.y }, { rotate: `${s.rot}deg` }, { scale: s.scale }] };
  });
  const exit = useExit(shared, 7);
  return (
    <Animated.View style={[styles.slip, { bottom: layout.height - layout.boomBase + 14 }, exit]} pointerEvents="box-none">
      <Animated.View style={style} pointerEvents="box-none">
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const SHARDS = (tones: PersonTones): (Shard & { fill: string; size: number; d: string })[] => {
  const random = seeded(77);
  const shapes = ["M-10 -3L3 -9L9 4L-4 8Z", "M-9 5L-2 -10L9 7Z", "M-10 -6L10 -2L1 9Z"];
  return [paint.coral, tones.band, CHAR, paint.amber, paint.coral, CHAR, tones.band, FIRE, paint.amber, CHAR].map((fill, i) => ({
    fill,
    angle: rad(-100 + i * 36 + (random() - 0.5) * 22),
    size: 15 + random() * 17,
    speed: 0.75 + random() * 0.5,
    spin: (random() < 0.5 ? -1 : 1) * (240 + random() * 300),
    life: 250 + random() * 130,
    d: shapes[i % 3]!,
  }));
};

/** Six pieces of the bomb as it was, heat and name included, ten shards and the tag. In front of everything, gone by 450 ms. */
const BoomPieces = memo(function BoomPieces({ motion, layout, cut, name, tones, danger }: Omit<Shared, "calm" | "reduce"> & { cut: Fracture; name: string; tones: PersonTones; danger: number }) {
  const { cx, cy, k, radius, height, tag, scale } = layout;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      {cut.pieces.map((polygon, i) => {
        const flight = PIECE_FLIGHTS[i]!;
        const xs = polygon.map((p) => p[0]);
        const ys = polygon.map((p) => p[1]);
        const left = Math.min(...xs) - 20;
        const top = i === 0 ? -250 : Math.min(...ys) - 20;
        const right = i === 0 ? Math.max(...xs, 170) + 20 : Math.max(...xs) + 20;
        const bottom = Math.max(...ys) + 20;
        // The two that come towards us are drawn large and start small, so that they stay sharp.
        const drawn = flight.scale > 1.5 ? flight.scale : 1;
        const middle: Point = [xs.reduce((a, b) => a + b, 0) / xs.length, ys.reduce((a, b) => a + b, 0) / ys.length];
        const away = Math.hypot(middle[0], middle[1] - 20) || 1;
        const thickness = sweep(polygon, i === 5 ? [0, 12] : [(-middle[0] / away) * 13, (-(middle[1] - 20) / away) * 13]);
        const outline = polyline(polygon, true);
        const [w, h] = [right - left, bottom - top];
        const id = `piece${i}`;
        return (
          <Flying key={id} motion={motion} layout={layout} flight={flight} drawn={drawn} left={cx + ((left + right) / 2) * k - (w * k * drawn) / 2} top={cy + ((top + bottom) / 2) * k - (h * k * drawn) / 2}>
            <Svg width={w * k * drawn} height={h * k * drawn} viewBox={`${f1(left)} ${f1(top)} ${f1(w)} ${f1(h)}`}>
              <Defs>
                <ClipPath id={id}>
                  <Path d={outline} />
                </ClipPath>
              </Defs>
              <Path d={thickness} fill={paint.ink} stroke={paint.ink} strokeWidth={9} strokeLinejoin="round" />
              <Path d={thickness} fill={paint.amber} />
              <Path d={outline} fill={paint.ink} stroke={paint.ink} strokeWidth={7} strokeLinejoin="round" />
              <G clipPath={`url(#${id})`}>
                <Shell id={id} />
                <StillHeat id={id} danger={danger} tones={tones} />
                <NameBand id={id} name={name} tones={tones} />
                <Glint lit={danger > 0.42} />
              </G>
              <Path d={outline} fill="none" stroke={paint.ink} strokeWidth={5} strokeLinejoin="round" />
              {i === 0 ? <Collar tones={collarFor(danger)} /> : null}
            </Svg>
          </Flying>
        );
      })}
      {SHARDS(tones).map((shard, i) => (
        <FlyingShard key={i} motion={motion} shard={shard} cx={cx} cy={cy} radius={radius} height={height} />
      ))}
      <TornTag motion={motion} layout={layout}>
        <Tag layout={layout} eyelet={{ x: tag.width - 20 * scale, y: tag.height * 0.5 }} />
      </TornTag>
    </View>
  );
});

function Flying({ motion: m, layout, flight, drawn, left, top, children }: { motion: BombMotion; layout: BombLayout; flight: Flight; drawn: number; left: number; top: number; children: ReactNode }) {
  const { width } = layout;
  const room = layout.boomBase - layout.head;
  const style = useAnimatedStyle(() => {
    const p = pieceAt(m.boom.value, flight, width, room);
    return { opacity: p.opacity, transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.rot}deg` }, { scale: p.scale / drawn }] };
  });
  return <Animated.View style={[{ position: "absolute", left, top }, style]}>{children}</Animated.View>;
}

function FlyingShard({ motion: m, shard, cx, cy, radius, height }: { motion: BombMotion; shard: Shard & { fill: string; size: number; d: string }; cx: number; cy: number; radius: number; height: number }) {
  const { fill, size, d, ...flight } = shard;
  const side = size * 2.4;
  const style = useAnimatedStyle(() => {
    const p = shardAt(m.boom.value, flight, radius, height);
    return { opacity: p.opacity, transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.rot}deg` }] };
  });
  return (
    <Animated.View style={[{ position: "absolute", left: cx - side / 2, top: cy - side / 2 }, style]}>
      <Svg width={side} height={side} viewBox="-12 -12 24 24">
        <Path d={d} fill={fill} stroke={paint.ink} strokeWidth={2.6} strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
}

function TornTag({ motion: m, layout, children }: { motion: BombMotion; layout: BombLayout; children: ReactNode }) {
  const { width, height, tag } = layout;
  const style = useAnimatedStyle(() => {
    const p = tornTagAt(m.boom.value, width, height);
    return { opacity: p.opacity, transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.rot}deg` }] };
  });
  return <Animated.View style={[{ position: "absolute", left: tag.x, top: tag.y, width: tag.width, height: tag.height }, style]}>{children}</Animated.View>;
}

export interface Blast {
  name: string;
  holderId: string;
  cut: Fracture;
  /** How hot it was when it went. */
  danger: number;
}

interface BehindProps extends Shared {
  boom: Blast;
  payers: readonly Payer[];
  big: boolean;
  locked: boolean;
  buttons: boolean;
  shout: string;
  on: string;
}

/** What stays in front of the burst: the two words, the slip and the wreck. The next bomb rolls in in front of it. */
function Behind({ boom, payers, big, locked, buttons, shout, on, ...shared }: BehindProps) {
  const several = payers.length > 1;
  const [slipHeight, setSlipHeight] = useState(several ? 160 : 112);
  const tones = personTones(boom.holderId);
  const place = useMemo(() => boomLayout(shared.layout, { shout, name: on, slipHeight, several }), [shared.layout, shout, on, slipHeight, several]);
  return (
    <>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Verdict {...shared} place={place} shout={shout} name={on} />
        {place.bowl ? <Wreck {...shared} place={place.bowl} tones={tones} /> : null}
      </View>
      <SlipLanding {...shared}>
        <PayerSlip payers={payers} width={shared.layout.width} big={big} locked={locked} buttons={buttons} onLayout={(event) => setSlipHeight(event.nativeEvent.layout.height)} />
      </SlipLanding>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        {place.neck ? <LooseNeck {...shared} place={place.neck} /> : null}
      </View>
    </>
  );
}

/** What flies: the held frame, then the pieces. Gone before the slip lands. */
function InFront({ motion, layout, boom }: { motion: BombMotion; layout: BombLayout; boom: Blast }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <BlackBomb motion={motion} layout={layout} cut={boom.cut} />
      <BoomPieces motion={motion} layout={layout} cut={boom.cut} name={boom.name} tones={personTones(boom.holderId)} danger={boom.danger} />
    </View>
  );
}

export const BombBoom = { Back, Behind, InFront };

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  sprite: { position: "absolute", left: -SPRITE / 2, top: -SPRITE / 2 },
  slip: { position: "absolute", left: 0, right: 0, alignItems: "center", paddingRight: 4 },
});
