import { useEffect, useMemo } from "react";
import { StyleSheet } from "react-native";
import Animated, { FadeIn, useSharedValue, type SharedValue } from "react-native-reanimated";
import { play } from "../clock";
import { polar } from "../arcs";
import type { Key } from "../keys";
import { LEAVE } from "../leave";
import { Part } from "../Part";
import type { Scene } from "../useScene";
import type { MinesLayout, Wreckage } from "./layout";
import { Clod, CLODS, Crater, Flash, PIECES, Shard, Sign, Silhouette, Verdict, Wreck } from "./MineArt";
import { BOOM } from "./steps";

const { flash: ON, blast: OFF } = BOOM;
const cut = (from: number, to: number): Key[] => [{ at: 0, o: 0 }, { at: from - 1, o: 0 }, { at: from, o: 1 }, { at: to, o: 1 }, { at: to + 1, o: 0 }];
const FLASH = cut(ON, OFF);
const CRATER: readonly Key[] = [
  { at: OFF - 1, s: 0.5, o: 0 },
  { at: OFF, s: 0.5, o: 1, ease: "burst" },
  { at: OFF + 144, s: 1.06, ease: "inOut" },
  { at: OFF + 240, s: 1 },
];
const WRECK = (k: number): Key[] => [
  { at: OFF + 20, y: 10, s: 0.4, r: -30, o: 0 },
  { at: OFF + 107, y: -60 * k, s: 0.75, r: -20, o: 1, ease: "inOut" },
  { at: OFF + 194, y: -84 * k, s: 1, r: 8, ease: "fall" },
  { at: OFF + 287, y: 7, sx: 1.04, sy: 0.95, r: 0, ease: "out" },
  { at: OFF + 310, y: 0, s: 1 },
];
const SHOUT: readonly Key[] = [
  { at: 430, s: 1.2, o: 0 },
  { at: 470, s: 1.14, o: 1, ease: "slam" },
  { at: 600, s: 1 },
];

interface Props {
  scene: Scene;
  layout: MinesLayout;
  wreckage: Wreckage;
  /** Where the block was, from the middle of the blast. */
  from: { x: number; y: number };
  verdict: string;
  loser: { id: string; name: string };
}

/**
 * The mine goes off. Mounted at the tap, still invisible: the block trembles 200 ms as any other would, then a flash
 * holds the black mine already split, and what follows is a hole, a wreck, and the loser's own sign falling back.
 */
export function Boom({ scene, layout, wreckage, from, verdict, loser }: Props) {
  const { calm, reduce, frame } = scene;
  const clock = useSharedValue(calm ? BOOM.length : 0);
  useEffect(() => play(clock, BOOM.length, calm), []);
  const { blast, shout } = layout;
  const { sign } = wreckage;
  const wreck = useMemo(() => WRECK(blast.k), [blast.k]);
  const clods = useMemo(
    () =>
      CLODS.map(([x, y, , turn]): Key[] => [
        { at: OFF - 1, s: 0.6, o: 0 },
        { at: OFF, s: 0.6, o: 1, ease: "burst" },
        { at: OFF + 180, x: x * blast.k * 1.25, y: y * blast.k * 1.35 - 20, r: turn * 2.4, s: 1.1, ease: "fall" },
        { at: OFF + 400, x: x * blast.k * 1.2 + (x < 0 ? -1 : 1) * frame.width * 0.66, y: y * blast.k + frame.height * 0.18, r: turn * 6, o: 1 },
        { at: OFF + 401, o: 0 },
      ]),
    [blast.k, frame.width, frame.height],
  );
  const fallen = useMemo((): Key[] => {
    const above = -shout.y - sign.y - sign.height - 60;
    return [
      { at: 439, x: 60, y: above, r: 38, o: 0 },
      { at: 440, o: 1, ease: "fall" },
      { at: 613, x: 0, y: 6, r: -8, ease: "out" },
      { at: 680, y: 0, r: -5 },
    ];
  }, [shout.y, sign.y, sign.height]);
  const come = reduce ? FadeIn.duration(150) : undefined;
  const middle = { left: blast.x, top: blast.y };
  return (
    <>
      <Animated.View pointerEvents="none" entering={come} exiting={calm ? undefined : LEAVE.down} style={StyleSheet.absoluteFill}>
        <Part clock={clock} keys={CRATER} style={[styles.point, middle]}>
          <Crater k={blast.k} />
        </Part>
        <Part clock={clock} keys={wreck} style={[styles.point, middle]}>
          <Wreck k={blast.k} />
        </Part>
        {calm
          ? null
          : clods.map((keys, n) => (
              <Part key={n} clock={clock} keys={keys} style={[styles.point, middle]}>
                <Clod k={blast.k} n={n} />
              </Part>
            ))}
      </Animated.View>
      <Animated.View pointerEvents="none" entering={come} exiting={calm ? undefined : LEAVE.fall} style={[styles.layer, { left: sign.x, top: sign.y, width: sign.width, height: sign.height }]}>
        <Part clock={clock} keys={fallen}>
          <Sign id={loser.id} name={loser.name} width={sign.width} height={sign.height} figure={null} broken />
        </Part>
      </Animated.View>
      <Animated.View pointerEvents="none" entering={come} exiting={calm ? undefined : LEAVE.up} style={[styles.layer, { left: shout.x, top: shout.y, width: shout.width, height: wreckage.shout.height }]}>
        <Part clock={clock} keys={SHOUT}>
          <Verdict text={verdict} size={wreckage.shout.size} width={shout.width} height={wreckage.shout.height} />
        </Part>
      </Animated.View>
      {calm ? null : <Burst clock={clock} from={from} layout={layout} width={frame.width} height={frame.height} />}
    </>
  );
}

/** Two pieces come at whoever is looking, the others leave the screen. */
const NEAR = [1, 4];
const START = 1.36;

function Burst({ clock, from, layout, width, height }: { clock: SharedValue<number>; from: { x: number; y: number }; layout: MinesLayout; width: number; height: number }) {
  const { blast } = layout;
  const { k } = blast;
  const shape = useMemo(
    (): Key[] => [
      { at: 0, x: from.x, y: from.y, s: 0.4, o: 0 },
      { at: ON - 1, x: from.x, y: from.y, s: 0.4, o: 0 },
      { at: ON, x: 0, y: 0, s: 0.94, o: 1 },
      { at: OFF, s: 1.04 },
      { at: OFF + 1, o: 0 },
    ],
    [from.x, from.y],
  );
  const shards = useMemo(
    () =>
      PIECES.map((piece, n): Key[] => {
        const near = NEAR.includes(n);
        const length = near ? 400 : 340;
        const [px, py] = [piece.x * k, piece.y * k];
        const [x, y] = polar(piece.way, near ? width * 0.42 : width * 0.95 + piece.reach * k * 2);
        const spin = (n % 2 ? 1 : -1) * (near ? 70 : 150);
        return [
          { at: OFF - 1, x: px * START, y: py * START, s: START, o: 0 },
          { at: OFF, o: 1, ease: "burst" },
          { at: OFF + length * 0.4, x: px + x * 0.42, y: py + y * 0.42 - (near ? 20 : 0), r: spin * 0.4, s: near ? 2 : START, ease: "fall" },
          { at: OFF + length, x: px + x * (near ? 1.7 : 1), y: py + (near ? height * 0.8 : y + 70), r: spin, s: near ? 4.2 : START },
          { at: OFF + length + 1, o: 0 },
        ];
      }),
    [k, width, height],
  );
  const middle = { left: blast.x, top: blast.y };
  return (
    <>
      <Part clock={clock} keys={FLASH} style={styles.corner}>
        <Flash width={width} height={height} x={blast.x} y={blast.y} />
      </Part>
      <Part clock={clock} keys={shape} style={[styles.point, middle]}>
        <Silhouette k={k} />
      </Part>
      {shards.map((keys, n) => (
        <Part key={n} clock={clock} keys={keys} style={[styles.point, middle]}>
          <Shard k={k} n={n} />
        </Part>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  corner: { left: 0, top: 0 },
  point: { position: "absolute", width: 0, height: 0 },
});
