import { memo, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming, ZoomIn, type SharedValue } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { easings } from "@/motion/easing";
import { run } from "../clock";
import { picture, Shout } from "../draw";
import type { Key } from "../keys";
import { LEAVE } from "../leave";
import { NamePlate } from "../NamePlate";
import { Part } from "../Part";
import type { Scene } from "../useScene";
import { hullAt, type CrashLayout } from "./layout";
import { Bolt, Chute, CHUTE, Cloud, Flame, Hull, Pad, Smoke, Spark } from "./RocketArt";
import { LIFT } from "./steps";

/** As long as a flight can be: one round in a thousand is still up there. */
export const FLIGHT = LIFT + 90_000;
const FLICKER = 90;

/** The rocket on the clock of the flight: off its pad in `LIFT` ms, then up and up, slower and slower. */
export function flightKeys(layout: CrashLayout, capMs: number): Key[] {
  const { x, parked, low } = layout;
  const steps = [0.12, 0.25, 0.4, 0.6, 0.85, 1.15, 1.5, 2, 2.8, 4];
  return [
    { at: 0, x, y: parked, ease: "inOut" },
    { at: 100, y: parked + 5, ease: "inOut" },
    { at: LIFT, y: low },
    ...steps.map((s): Key => ({ at: LIFT + s * capMs, y: hullAt(layout, s * capMs, capMs) })),
  ];
}

interface FlightProps {
  scene: Scene;
  layout: CrashLayout;
  clock: SharedValue<number>;
  capMs: number;
  /** In the air, or about to be: flame, smoke, a sky that goes by. */
  lit: boolean;
  stake: number;
  heat: number;
  seats: string;
  word: string;
  /** Above half of what is at stake there are no clouds any more. */
  high: boolean;
}

/** The rocket and all that goes by it. Only the number, its wear and its lights are React's business. */
export function Flight({ scene, layout, clock, capMs, lit, stake, heat, seats, word, high }: FlightProps) {
  const { frame, reduce, still } = scene;
  const { k, x } = layout;
  const keys = useMemo(() => flightKeys(layout, capMs), [layout, capMs]);
  // Without movement the rocket is higher each time it looks worse.
  const stepped = lit ? hullAt(layout, heat * 0.55 * capMs, capMs) : layout.parked;
  const ground = useMemo((): Key[] => [{ at: 0, y: 0 }, { at: 80, y: 0, ease: "fall" }, { at: LIFT + 160, y: frame.height - layout.pad + 40 }], [frame.height, layout.pad]);
  const plume = frame.height - layout.high - 130 * k;
  const rocket = (
    <>
      <Lit clock={clock} on={lit} steady={reduce}>
        <Turn clock={clock} still={still}>
          {[0, 1, 2].map((n) => (
            <View key={n} style={[styles.point, { top: 134 * k }]}>
              <Smoke k={k} phase={n / 3} left={x} length={plume} dark={heat >= 4} />
            </View>
          ))}
        </Turn>
      </Lit>
      <Rattle clock={clock} capMs={capMs} still={still}>
        <Lit clock={clock} on={lit} steady={reduce}>
          <Turn clock={clock} still={still}>
            {[0, 1, 2].map((n) => (
              <Flame key={n} k={k} n={n} />
            ))}
          </Turn>
        </Lit>
        <Hull k={k} stake={stake} heat={heat} seats={seats} word={word} />
      </Rattle>
      {heat > 0 && !still ? <Loose key={heat} k={k} n={heat} /> : null}
    </>
  );
  return (
    <>
      <Sky scene={scene} clock={clock} lit={lit} high={high} />
      {reduce ? (
        lit ? null : <Pad width={frame.width} layout={layout} below={frame.height - layout.pad + 20} />
      ) : (
        <Part clock={clock} keys={ground} style={{ left: 0, top: 0, width: 0, height: 0 }}>
          <View style={{ top: layout.pad }}>
            <Pad width={frame.width} layout={layout} below={frame.height - layout.pad + 20} />
          </View>
        </Part>
      )}
      {reduce ? (
        <View style={[styles.point, { left: x, top: stepped }]}>{rocket}</View>
      ) : (
        <Part clock={clock} keys={keys} style={styles.point}>
          {rocket}
        </Part>
      )}
    </>
  );
}

/** Not there on the pad. */
function Lit({ clock, on, steady, children }: { clock: SharedValue<number>; on: boolean; steady: boolean; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => {
    const t = steady ? 1 : Math.min(1, Math.max(0, (clock.value - 60) / 240));
    return { opacity: on && t > 0 ? 1 : 0, transform: [{ scale: Math.max(0.01, t) }] };
  }, [on, steady]);
  return <Animated.View style={[styles.point, style]}>{children}</Animated.View>;
}

/** Drawings shown one after the other, so that fire and smoke seem to run. */
function Turn({ clock, still, children }: { clock: SharedValue<number>; still: boolean; children: React.ReactNode[] }) {
  return (
    <>
      {children.map((child, n) =>
        still ? (n === 0 ? child : null) : (
          <Shown key={n} clock={clock} n={n} of={children.length}>
            {child}
          </Shown>
        ),
      )}
    </>
  );
}

function Shown({ clock, n, of, children }: { clock: SharedValue<number>; n: number; of: number; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: Math.floor(clock.value / FLICKER) % of === n ? 1 : 0 }), [n, of]);
  return <Animated.View style={[styles.point, style]}>{children}</Animated.View>;
}

/** It shakes more and more, by the time it has been up. */
function Rattle({ clock, capMs, still, children }: { clock: SharedValue<number>; capMs: number; still: boolean; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => {
    if (still) return { transform: [] };
    const t = clock.value - LIFT;
    const a = t <= 0 ? 0 : Math.min(1, t / (2 * capMs));
    return { transform: [{ translateX: Math.sin(t / 17) * 3.2 * a }, { rotate: `${Math.sin(t / 29) * 2.1 * a}deg` }] };
  }, [still, capMs]);
  return <Animated.View style={[styles.point, style]}>{children}</Animated.View>;
}

/** A bolt that has had enough. */
function Loose({ k, n }: { k: number; n: number }) {
  const clock = useSharedValue(0);
  const side = n % 2 ? -1 : 1;
  const keys = useMemo(
    (): Key[] => [
      { at: 0, x: side * 60 * k, y: 10 * k, s: 0.6, o: 1, ease: "out" },
      { at: 240, x: side * 118 * k, y: -34 * k, s: 1.5, r: side * 160, ease: "fall" },
      { at: 820, x: side * 170 * k, y: 420 * k, s: 1.5, r: side * 520 },
      { at: 821, o: 0 },
    ],
    [k, side],
  );
  useEffect(() => run(clock, 830), []);
  return (
    <Part clock={clock} keys={keys} style={styles.point}>
      <Bolt k={Math.max(0.8, k)} />
    </Part>
  );
}

const THINGS = [
  { left: 0.72, width: 96, speed: 1 },
  { left: 0.5, width: 64, speed: 0.7 },
  { left: 0.32, width: 22, speed: 0.4 },
  { left: 0.42, width: 84, speed: 1 },
  { left: 0.88, width: 64, speed: 0.7 },
  { left: 0.2, width: 22, speed: 0.4 },
  { left: 0.9, width: 26, speed: 0.55 },
  { left: 0.6, width: 18, speed: 0.4 },
] as const;

const Sky = memo(function Sky({ scene, clock, lit, high }: { scene: Scene; clock: SharedValue<number>; lit: boolean; high: boolean }) {
  const { frame, still } = scene;
  return (
    <>
      {THINGS.map((thing, n) => {
        const cloud = thing.width > 40;
        return (
          <Passing key={n} clock={clock} still={still} span={frame.height + 140} start={((n * 0.37) % 1) * frame.height * 0.8 + frame.head} speed={thing.speed} left={thing.left * frame.width} shown={cloud ? !high : high && lit}>
            {cloud ? <Cloud width={thing.width * Math.max(1, frame.scale)} /> : <Spark width={thing.width * Math.max(1, frame.scale)} />}
          </Passing>
        );
      })}
    </>
  );
});

function Passing({ clock, still, span, start, speed, left, shown, children }: { clock: SharedValue<number>; still: boolean; span: number; start: number; speed: number; left: number; shown: boolean; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => {
    const t = still ? 0 : Math.max(0, clock.value - 200);
    const far = 0.13 * t + 0.000016 * t * t;
    return { opacity: still ? (shown ? 1 : 0) : withTiming(shown ? 1 : 0, { duration: 300 }), transform: [{ translateY: ((start + far * speed) % span) - 90 }] };
  }, [still, span, start, speed, shown]);
  return <Animated.View style={[styles.point, { left }, style]}>{children}</Animated.View>;
}

/** Who is in, on the tower, before they become the tiles. */
export function Crew({ scene, layout, players }: { scene: Scene; layout: CrashLayout; players: readonly { id: string; name: string }[] }) {
  const { plates } = layout;
  return (
    <Animated.View exiting={scene.calm ? undefined : LEAVE.toLeft} style={StyleSheet.absoluteFill}>
      {players.map((p, i) => (
        <View key={p.id} style={[styles.layer, { left: plates.x, top: plates.y + i * plates.pitch }]}>
          <NamePlate id={p.id} name={p.name} width={plates.width} height={plates.height} />
        </View>
      ))}
    </Animated.View>
  );
}

export function Beat({ scene, layout, n }: { scene: Scene; layout: CrashLayout; n: number }) {
  const size = Math.min(layout.side * 1.5, (scene.frame.low ? 120 : 170) * Math.max(1, scene.frame.scale), layout.base - scene.frame.head - 20);
  return (
    <Animated.View key={n} entering={scene.calm ? undefined : ZoomIn.duration(180).easing(easings.overshoot)} style={[styles.layer, { left: 8, top: scene.frame.head + 8, width: layout.side, height: size }]}>
      {picture(layout.side, size, null, Shout(layout.side / 2, size * 0.86, String(n), size))}
    </Animated.View>
  );
}

const FALL = 3600;
/** Out of the hull, the canopy opens, then a slow way down. Two who leave together do not hide each other. */
export function Jump({ scene, layout, id, name, order, from }: { scene: Scene; layout: CrashLayout; id: string; name: string; order: number; from: number }) {
  const { calm, frame } = scene;
  const clock = useSharedValue(0);
  const k = Math.min(1.2, Math.max(0.62, (layout.side + 24) / 190));
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!calm) run(clock, FALL);
    const timer = setTimeout(() => setGone(true), scaled(calm ? 1_500 : FALL));
    return () => clearTimeout(timer);
  }, []);
  const lane = Math.max(8, (order % 2 ? layout.side - CHUTE.width * k * 0.86 : 6)) + 70 * k;
  const y = frame.head + 10 + (order % 3) * 104 * k;
  const keys = useMemo(
    (): Key[] => [
      { at: 0, x: layout.x - 60 * layout.k, y: from, s: 0.25, r: 40, ease: "out" },
      { at: 340, x: lane, y, s: 1.08, r: -9, ease: "inOut" },
      { at: 700, y: y + 14, s: 1, r: 5, ease: "inOut" },
      { at: 1_700, y: y + (layout.base - y) * 0.45, r: -5, ease: "in" },
      { at: FALL, y: layout.base + 40, r: 4 },
    ],
    [],
  );
  if (gone) return null;
  if (calm)
    return (
      <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(150)} style={[styles.point, { left: lane, top: y + 20 }]}>
        <Chute id={id} name={name} k={k} />
      </Animated.View>
    );
  return (
    <Part clock={clock} keys={keys} style={styles.point}>
      <Chute id={id} name={name} k={k} />
    </Part>
  );
}

const styles = StyleSheet.create({
  point: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
  layer: { position: "absolute" },
});
