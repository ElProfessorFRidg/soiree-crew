import { useEffect, useMemo } from "react";
import { StyleSheet, type LayoutChangeEvent } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import type { Payer } from "../ui/penalties";
import { play } from "./clock";
import { bake, poseAt } from "./keys";
import { LEAVE } from "./leave";
import { PayerBlock } from "./PayerBlock";
import type { Scene } from "./useScene";

/** The paper lands in 200 ms, with one overshoot. */
const LANDING = 200;

interface Props {
  scene: Scene;
  payers: readonly Payer[];
  /** How many are at the table. */
  seats: number;
  /** ms before it lands. */
  at: number;
  left: number;
  width: number;
  /** From the bottom of the screen. */
  bottom: number;
  maxHeight: number;
  /** The one payer is already named giant on the drawing. */
  alone?: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
}

/** Where who pays is told: the paper falls on the drawing, just above the dock. */
export function SlipSpot({ scene, payers, seats, at, left, width, bottom, maxHeight, alone, onLayout }: Props) {
  const { calm, reduce, drunk, frame, lock, act } = scene;
  const clock = useSharedValue(calm ? at + LANDING : 0);
  useEffect(() => play(clock, at + LANDING, calm), []);
  const track = useMemo(
    () =>
      bake([
        { at, y: -30, s: 1.06, o: 0, ease: "out" },
        { at: at + 50, y: -22, s: 1.055, o: 1, ease: "slam" },
        { at: at + LANDING, y: 0, s: 1 },
      ]),
    [at],
  );
  const landing = useAnimatedStyle(() => {
    const p = poseAt(track, clock.value);
    return { opacity: p.o, transform: [{ translateY: p.y }, { scale: p.sx }] };
  }, [track]);
  // The buttons on the paper have the lock of all the others: a double tap must not draw a forfeit and swap it.
  const guarded = payers.map((p) => ({ ...p, draw: p.draw && act(p.draw, 400), swap: p.swap && act(p.swap, 400) }));
  return (
    <Animated.View entering={reduce ? FadeIn.duration(150) : undefined} exiting={calm ? undefined : LEAVE.down} style={[styles.spot, { left, bottom, width }]} pointerEvents="box-none">
      <Animated.View style={landing} pointerEvents="box-none">
        <PayerBlock payers={guarded} width={width} maxHeight={maxHeight} big={drunk} low={frame.low} locked={lock.locked} buttons seats={seats} alone={alone} onLayout={onLayout} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ spot: { position: "absolute" } });
