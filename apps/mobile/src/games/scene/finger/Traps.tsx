import { memo, useEffect, useLayoutEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { FINGER_SETTLE_MS, type Finger } from "@crew/games";
import { easings } from "@/motion/easing";
import { play, run, useIdle } from "../clock";
import type { Key } from "../keys";
import { LEAVE } from "../leave";
import { Part } from "../Part";
import type { Scene } from "../useScene";
import { biggest, heroPlace, trapScale, TRAP } from "./layout";
import { dudAt, HIT, SNAP, twitches, type Twitch } from "./steps";
import { Bar, Board, Cheese, Crumb, Ring, Snap, Spring } from "./TrapArt";

const REST: readonly Key[] = [{ at: 0 }];
const LAND: readonly Key[] = [{ at: 0, s: 1.35, o: 0.6, ease: "out" }, { at: 100, s: 0.93, o: 1, ease: "inOut" }, { at: 170, s: 1 }];
const SWEEP: readonly Key[] = [{ at: 0, sy: 0.15, ease: "out" }, { at: 140, sy: 1.08, ease: "inOut" }, { at: 200, sy: 1 }];
const LANDED = 200;
/** The bar comes over and down, in the time of one frame or two. */
const shut = (at: number, again = 0): Key[] => [
  { at, sy: 1, ease: "in" },
  { at: at + 70, sy: -1.12, ease: "out" },
  { at: at + 125, sy: -1 + again, ease: "in" },
  { at: at + 175, sy: -1 },
];
const SHUT = shut(HIT - 45);
const SQUASHED: readonly Key[] = [{ at: HIT, s: 1 }, { at: HIT + 30, sx: 1.2, sy: 0.6, ease: "out" }, { at: HIT + 140, sx: 1.1, sy: 0.74 }];
/** All the others have gone, and this one trembles. */
const TREMBLE: readonly Key[] = [0, -3, 3, -4, 4, -3, 0].map((r, i) => ({ at: HIT - 190 + i * 24, r }));
const CLOUD: readonly Key[] = [{ at: HIT + 19, s: 0.1, r: -16, o: 0 }, { at: HIT + 20, s: 0.3, o: 1, ease: "burst" }, { at: HIT + 150, s: 1.12, r: 3, ease: "inOut" }, { at: HIT + 240, s: 1, r: 0 }];
const RING: readonly Key[] = [{ at: HIT + 230, s: 1.9, o: 0, ease: "slam" }, { at: HIT + 400, s: 1, o: 1 }];
const PULSE: readonly Key[] = [{ at: 0, s: 1, ease: "inOut" }, { at: 260, s: 1.16, ease: "inOut" }, { at: 620, s: 1 }];
const CRUMBS = [[-1.5, -0.7, -220], [-0.8, -1.5, 160], [0.6, -1.6, -140], [1.6, -0.5, 240], [1.1, 1.2, -200], [-1.2, 1, 180]] as const;
const crumb = ([x, y, r]: readonly [number, number, number]): Key[] => [{ at: HIT, o: 0 }, { at: HIT + 1, o: 1, ease: "burst" }, { at: HIT + 380, x: x * 120, y: y * 120, r, ease: "in" }, { at: HIT + 460, y: y * 120 + 40, o: 0 }];
const CRUMB_WAYS = CRUMBS.map(crumb);
const NERVOUS: readonly Key[] = [{ at: 0, sy: 1, ease: "out" }, { at: 100, sy: 0.84, ease: "inOut" }, { at: 210, sy: 1.04, ease: "inOut" }, { at: 300, sy: 0.94, ease: "inOut" }, { at: 420, sy: 1 }];
const SWAY: readonly Key[] = [0, -1.8, 1.4, -0.7, 0].map((r, i) => ({ at: i * 105, r }));
const NERVES = 420;

/** Nobody plays yet: one trap, set, that cannot keep still. */
export function Hero({ scene }: { scene: Scene }) {
  const { frame, calm, still } = scene;
  const { x, y, k } = useMemo(() => heroPlace(frame), [frame]);
  const clock = useSharedValue(NERVES);
  useIdle(clock, !still, { length: NERVES, first: 1_400, every: 3_200, times: 3 });
  return (
    <Animated.View entering={calm ? undefined : FadeIn.duration(scaled(180))} exiting={calm ? undefined : LEAVE.shrink} style={[styles.point, { left: x, top: y }]}>
      <Part clock={clock} keys={SWAY} style={styles.point}>
        <Board k={k} label="" />
        <Cheese k={k} />
        <Part clock={clock} keys={NERVOUS} style={[styles.point, { top: TRAP.hinge * k }]}>
          <Bar k={k} />
        </Part>
        <Spring k={k} />
      </Part>
    </Animated.View>
  );
}

interface TrapsProps {
  scene: Scene;
  fingers: readonly Finger[];
  /** ms of the last finger that came or went: the wait starts again from there. */
  changedAt: number;
  settling: boolean;
  chosenId: string | null;
  /** Once the table has said whose finger it is. */
  owner: { id: string; name: string } | null;
}

/** One trap per finger, on the very spot where it touches. The one that snaps never moves away from its finger. */
export function Traps({ scene, fingers, changedAt, settling, chosenId, owner }: TrapsProps) {
  const { frame, calm, still } = scene;
  const settle = useSharedValue(0);
  useEffect(() => {
    if (settling && !calm) run(settle, FINGER_SETTLE_MS);
    else settle.value = 0;
  }, [settling, changedAt, calm]);
  const pick = useSharedValue(0);
  useLayoutEffect(() => {
    if (!chosenId) pick.value = 0;
    else if (calm) pick.value = SNAP.length;
    else run(pick, SNAP.length);
  }, [chosenId]);
  const pulse = useSharedValue(620);
  useIdle(pulse, chosenId !== null && !still, { length: 620, first: 1_600, every: 1_700, times: 4 });

  const K = biggest(frame);
  const k = trapScale(fingers, frame) / K;
  const moves = useMemo(() => twitches(fingers.length), [fingers.length]);
  const others = fingers.length - 1;
  let dud = -1;
  return (
    <>
      {chosenId ? <Cloud fingers={fingers} chosenId={chosenId} pick={pick} k={K} calm={calm} /> : null}
      {fingers.map((finger, i) => {
        const mine = finger.id === chosenId;
        if (chosenId && !mine) dud++;
        return (
          <Animated.View key={finger.id} exiting={calm ? undefined : LEAVE.shrink} style={[styles.point, { left: finger.x, top: finger.y }, mine && styles.front]}>
            <Trap K={K} k={k} calm={calm} slot={finger.slot} settle={settle} pick={pick} pulse={pulse} move={moves[i]!} fate={!chosenId ? null : mine ? "caught" : "spared"} at={dudAt(dud, others)} owner={mine ? owner : null} />
          </Animated.View>
        );
      })}
    </>
  );
}

function Cloud({ fingers, chosenId, pick, k, calm }: { fingers: readonly Finger[]; chosenId: string; pick: SharedValue<number>; k: number; calm: boolean }) {
  const at = fingers.find((f) => f.id === chosenId);
  if (!at) return null;
  return (
    <Animated.View entering={calm ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : LEAVE.shrink} style={[styles.point, styles.behind, { left: at.x, top: at.y }]}>
      <Part clock={pick} keys={CLOUD} style={[styles.point, { top: -18 * k }]}>
        <Snap k={k} />
      </Part>
      {calm
        ? null
        : CRUMB_WAYS.map((way, n) => (
            <Part key={n} clock={pick} keys={way} style={styles.point}>
              <Crumb k={k} n={n} />
            </Part>
          ))}
    </Animated.View>
  );
}

interface TrapProps {
  /** The size it is painted at, and how much of it there is room for. */
  K: number;
  k: number;
  calm: boolean;
  slot: number;
  settle: SharedValue<number>;
  pick: SharedValue<number>;
  pulse: SharedValue<number>;
  move: Twitch;
  fate: "caught" | "spared" | null;
  /** ms before it snaps on nothing. */
  at: number;
  owner: { id: string; name: string } | null;
}

const Trap = memo(function Trap({ K, k, calm, slot, settle, pick, pulse, move, fate, at, owner }: TrapProps) {
  const land = useSharedValue(calm ? LANDED : 0);
  useEffect(() => play(land, LANDED, calm), []);
  const fitted = useAnimatedStyle(() => ({ transform: [{ scale: calm ? k : withTiming(k, { duration: 120, easing: easings.out }) }] }), [k, calm]);
  const keys = useMemo(() => {
    if (fate === "caught")
      return {
        bar: SHUT,
        // It grows from the finger, and stays on it.
        all: [...TREMBLE, { at: HIT, s: 1, r: 0, ease: "out" }, { at: HIT + 130, s: 1.1 / k, r: -7, ease: "inOut" }, { at: HIT + 210, s: 0.97 / k, r: -2, ease: "inOut" }, { at: HIT + 270, s: 1 / k, r: -3 }] as Key[],
        cheese: SQUASHED,
        fresh: REST,
        spent: REST,
      };
    if (fate === "spared")
      return {
        bar: shut(at, 0.35),
        all: [{ at, s: 1, ease: "out" }, { at: at + 70, s: 1.07, ease: "inOut" }, { at: at + 200, s: 0.86 }] as Key[],
        cheese: [{ at: at + 40, o: 1, s: 1, ease: "out" }, { at: at + 100, o: 0, s: 0.4 }] as Key[],
        fresh: [{ at: at + 69, o: 1 }, { at: at + 70, o: 0 }] as Key[],
        spent: [{ at: at + 69, o: 0 }, { at: at + 70, o: 1 }] as Key[],
      };
    return { bar: REST, all: REST, cheese: REST, fresh: REST, spent: REST };
  }, [fate, at, k]);
  const number = String(slot + 1);
  return (
    <Animated.View style={[styles.point, fitted]}>
      <Part clock={land} keys={LAND} style={styles.point}>
        <Part clock={settle} keys={fate ? REST : move.board} style={styles.point}>
          <Part clock={pick} keys={keys.all} style={styles.point}>
            <Part clock={pick} keys={keys.fresh} style={styles.point}>
              <Board k={K} label={owner ? owner.name : number} person={owner?.id ?? null} />
            </Part>
            {fate === "spared" ? (
              <Part clock={pick} keys={keys.spent} style={styles.point}>
                <Board k={K} label={number} spent />
              </Part>
            ) : null}
            <Part clock={pick} keys={keys.cheese} style={styles.point}>
              <Cheese k={K} />
            </Part>
            <Part clock={pick} keys={keys.bar} style={[styles.point, { top: TRAP.hinge * K }]}>
              <Part clock={settle} keys={fate ? REST : move.bar} style={styles.point}>
                <Part clock={land} keys={SWEEP} style={styles.point}>
                  <Bar k={K} />
                </Part>
              </Part>
            </Part>
            <Spring k={K} />
            {fate === "caught" ? (
              <Part clock={pick} keys={RING} style={styles.point}>
                <Part clock={pulse} keys={PULSE} style={styles.point}>
                  <Ring k={K} />
                </Part>
              </Part>
            ) : null}
          </Part>
        </Part>
      </Part>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  point: { position: "absolute", width: 0, height: 0 },
  front: { zIndex: 2 },
  behind: { zIndex: 1 },
});
