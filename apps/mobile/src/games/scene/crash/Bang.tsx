import { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, useSharedValue, type SharedValue } from "react-native-reanimated";
import { play } from "../clock";
import { paint } from "../colours";
import type { Key } from "../keys";
import { LEAVE } from "../leave";
import { NamePlate } from "../NamePlate";
import { Part } from "../Part";
import type { Scene } from "../useScene";
import { Words } from "../Words";
import type { BigWords } from "../bigWords";
import { Core, Flash, Nose, Petals, Shard, SHARDS } from "./RocketArt";
import { BANG } from "./steps";

const FLASH: readonly Key[] = [
  { at: 0, o: 1 },
  { at: BANG.flash, o: 1 },
  { at: BANG.flash + 1, o: 0 },
];
const WORDS: readonly Key[] = [
  { at: BANG.shout, s: 1.5, o: 0 },
  { at: BANG.shout + 30, s: 1.4, o: 1, ease: "slam" },
  { at: BANG.shout + 220, s: 1 },
];
/** Where the four pieces go, in widths of the screen. */
const WAYS = [
  { x: 0.1, y: -1.3, r: -80, s: 1.5, from: [0, -130] },
  { x: -1.05, y: -0.3, r: -130, s: 2.4, from: [-40, 0] },
  { x: 0.95, y: 0.2, r: 120, s: 2.6, from: [44, 0] },
  { x: -0.2, y: 1.6, r: 60, s: 1.4, from: [0, 110] },
] as const;

interface Props {
  scene: Scene;
  /** Where the rocket was. */
  rocket: { x: number; y: number; k: number };
  /** Middle of the burst, and the width it has. */
  middle: number;
  across: number;
  words: BigWords;
  wordsTop: number;
  /** Who it caught: their names fly out of it. Nobody: a real firework. */
  caught: readonly { id: string; name: string }[];
  colours: string;
  /** From the top of the screen, once the paper has said how tall it is. */
  noseTop: number | null;
}

/** The rocket bursts: one light with its shape in ink, then petals, pieces, names, the word, and its nose that falls back. */
export function Bang({ scene, rocket, middle, across, words, wordsTop, caught, colours, noseTop }: Props) {
  const { calm, reduce, frame } = scene;
  const { width, height, head } = frame;
  const clock = useSharedValue(calm ? BANG.length : 0);
  useEffect(() => play(clock, BANG.length, calm), []);
  const reach = Math.max(across, middle - head) * 0.74;
  const core = Math.min(across * 0.44, (middle - head) * 1.05, 260);
  const [dx, dy] = [rocket.x - across / 2, rocket.y - middle];
  const petals = useMemo(
    (): Key[] => [
      { at: BANG.burst - 1, x: dx, y: dy, s: 0.02, o: 0 },
      { at: BANG.burst, o: 1, ease: "burst" },
      { at: BANG.burst + 300, x: 0, y: 0, s: 1.05, r: 5, ease: "inOut" },
      { at: BANG.burst + 420, s: 1, r: 6 },
    ],
    [dx, dy],
  );
  const heart = useMemo(
    (): Key[] => [
      { at: BANG.burst - 1, x: dx, y: dy, s: 0.02, r: -20, o: 0 },
      { at: BANG.burst, o: 1, ease: "burst" },
      { at: BANG.burst + 230, x: 0, y: 0, s: 1.08, r: 0, ease: "inOut" },
      { at: BANG.burst + 320, s: 1 },
    ],
    [dx, dy],
  );
  const come = reduce ? FadeIn.duration(150) : undefined;
  const at = { left: across / 2, top: middle };
  return (
    <>
      <Animated.View pointerEvents="none" entering={come} exiting={calm ? undefined : LEAVE.shrink} style={StyleSheet.absoluteFill}>
        <Part clock={clock} keys={petals} style={[styles.point, at]}>
          <Petals reach={reach} up={middle - head - 8} colours={colours} />
        </Part>
        <Part clock={clock} keys={heart} style={[styles.point, at]}>
          <Core r={core} calm={caught.length === 0} />
        </Part>
      </Animated.View>
      {noseTop !== null ? <Fallen scene={scene} clock={clock} top={noseTop} /> : null}
      {calm ? null : (
        <>
          {Array.from({ length: SHARDS }, (_, n) => (
            <Flying key={n} clock={clock} n={n} rocket={rocket} width={width} />
          ))}
          {caught.map((p, i) => (
            <Thrown key={p.id} clock={clock} person={p} i={i} of={caught.length} rocket={rocket} width={width} height={height} />
          ))}
        </>
      )}
      <Animated.View pointerEvents="none" entering={come} exiting={calm ? undefined : LEAVE.up} style={[styles.layer, { left: 0, top: wordsTop, width: across, height: words.lines.length * words.pitch }]}>
        <Part clock={clock} keys={WORDS}>
          <Words words={words} width={across} />
        </Part>
      </Animated.View>
    </>
  );
}

function Flying({ clock, n, rocket, width }: { clock: SharedValue<number>; n: number; rocket: Props["rocket"]; width: number }) {
  const keys = useMemo((): Key[] => {
    const way = WAYS[n]!;
    const [x, y] = [rocket.x + way.from[0] * rocket.k, rocket.y + way.from[1] * rocket.k];
    return [
      { at: BANG.flash - 2, x, y, o: 0 },
      { at: BANG.flash - 1, o: 1, ease: "burst" },
      { at: 700, x: x + way.x * width, y: y + way.y * width, r: way.r, s: way.s },
      { at: 701, o: 0 },
    ];
  }, []);
  return (
    <Part clock={clock} keys={keys} style={styles.origin}>
      <Shard k={rocket.k} n={n} />
    </Part>
  );
}

const PLATE = { width: 124, height: 44 } as const;
/** The names of those who were inside, out and spinning, down to where the paper will be. */
function Thrown({ clock, person, i, of, rocket, width, height }: { clock: SharedValue<number>; person: { id: string; name: string }; i: number; of: number; rocket: Props["rocket"]; width: number; height: number }) {
  const keys = useMemo((): Key[] => {
    const spread = of === 1 ? 0 : (i / (of - 1)) * 2 - 1;
    const turn = i % 2 ? -1 : 1;
    const top = height * (0.2 + (i % 3) * 0.06);
    return [
      { at: BANG.flash - 2, x: rocket.x, y: rocket.y, s: 0.5, o: 0 },
      { at: BANG.flash - 1, o: 1, ease: "out" },
      { at: 330, x: width / 2 + spread * width * 0.36, y: top, s: 1.25, r: turn * 150, ease: "fall" },
      { at: 760, x: width / 2 + spread * width * 0.42, y: height + 60, s: 1.1, r: turn * 330 },
      { at: 761, o: 0 },
    ];
  }, []);
  return (
    <Part clock={clock} keys={keys} style={styles.origin}>
      <View style={{ left: -PLATE.width / 2, top: -PLATE.height / 2 }}>
        <NamePlate id={person.id} name={person.name} {...PLATE} />
      </View>
    </Part>
  );
}

function Fallen({ scene, clock, top }: { scene: Scene; clock: SharedValue<number>; top: number }) {
  const { frame, calm } = scene;
  const k = 0.72 * Math.max(1, Math.min(1.5, frame.scale));
  const keys = useMemo(
    (): Key[] => [
      { at: BANG.nose, x: 40, y: -360, r: -60, o: 0 },
      { at: BANG.nose + 40, x: 30, y: -300, r: -20, o: 1, ease: "fall" },
      { at: BANG.nose + 350, x: 0, y: 0, r: 175, ease: "out" },
      { at: BANG.nose + 420, r: 168 },
    ],
    [],
  );
  return (
    <Animated.View pointerEvents="none" exiting={calm ? undefined : LEAVE.fall} style={[styles.point, { left: frame.width * 0.5, top }]}>
      <Part clock={clock} keys={keys} style={styles.origin}>
        <Nose k={k} />
      </Part>
    </Animated.View>
  );
}

/** Mounted all along the flight, invisible: at the burst there is nothing left to draw but the light itself. */
export function Light({ scene, rocket, on }: { scene: Scene; rocket: Props["rocket"]; on: boolean }) {
  const clock = useSharedValue<number>(BANG.length);
  useEffect(() => {
    if (on) play(clock, BANG.length, false);
  }, [on]);
  const { width, height } = scene.frame;
  return (
    <Part clock={clock} keys={FLASH} style={[styles.origin, { width, height, backgroundColor: paint.cream }]}>
      <View style={[styles.point, { left: rocket.x, top: rocket.y }]}>
        <Flash reach={width * 1.05} k={rocket.k} />
      </View>
    </Part>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  origin: { left: 0, top: 0 },
  point: { position: "absolute", width: 0, height: 0 },
});
