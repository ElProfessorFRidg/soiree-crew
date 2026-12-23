import { memo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { paint, type PersonTones } from "../colours";
import { burnt, fireWave, floorEdge, TIMES, WALLS } from "./motion";
import type { BombMotion } from "./useBombMotion";
import { ropeTip, type BombLayout } from "./layout";

interface Props {
  motion: BombMotion;
  layout: BombLayout;
  /** Wall of the person in play, before the fuse is lit. */
  wall: string;
  /** Floors of the two bombs. */
  floors: readonly [PersonTones, PersonTones];
  /** Danger step, 0 to 3. */
  step: number;
  calm: boolean;
  reduce: boolean;
  /** The end shelf draws its own boards. */
  bare?: boolean;
}

const DISC = 360;

/** The room: a wall in their colour that catches fire, a floor that changes with the bomb. */
export const BombGround = memo(function BombGround({ motion: m, layout, wall, floors, step, calm, reduce, bare = false }: Props) {
  const { width, floor, height } = layout;
  const brick = useAnimatedStyle(() => {
    const t = m.light.value;
    if (t < 0) return { opacity: 0 };
    if (calm) return { opacity: reduce ? Math.min(1, t / TIMES.fade) : 1 };
    return { opacity: t >= 430 ? 1 : 0 };
  });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[styles.wall, { height: bare ? height : floor, backgroundColor: wall }]}>
        {calm || bare ? null : <FireDisc motion={m} layout={layout} colour={paint.amber} front="amber" />}
        {calm || bare ? null : <FireDisc motion={m} layout={layout} colour={WALLS[0]} front="brick" />}
        {bare ? null : <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: WALLS[step] ?? WALLS[0] }, brick]} />}
      </View>
      {(bare ? [] : ([0, 1] as const)).map((slot) => (
        <Floor key={slot} slot={slot} motion={m} top={floor} height={height - floor} width={width} colour={floors[slot].floor} calm={calm} />
      ))}
    </View>
  );
});

function FireDisc({ motion: m, layout, colour, front }: { motion: BombMotion; layout: BombLayout; colour: string; front: "amber" | "brick" }) {
  const tip = ropeTip(layout.rope.points, layout.rope.length * (1 - burnt(0, true, -1)));
  const far = Math.hypot(layout.width + 30, layout.floor - tip.y);
  const style = useAnimatedStyle(() => {
    const t = m.light.value;
    const share = t < 0 || t >= 430 ? 0 : fireWave(t)[front];
    return { opacity: share > 0 ? 1 : 0, transform: [{ scale: Math.max(0.01, (far * share) / DISC) }] };
  });
  return <Animated.View style={[styles.disc, { left: tip.x - DISC, top: tip.y - DISC, backgroundColor: colour }, style]} />;
}

/** Edge to edge with the other one: no floor is ever over another, so which is on top never matters. */
function Floor({ slot, motion: m, top, height, width, colour, calm }: { slot: 0 | 1; motion: BombMotion; top: number; height: number; width: number; colour: string; calm: boolean }) {
  const style = useAnimatedStyle(() => {
    const edge = m.pass.value >= TIMES.pass ? width : floorEdge(m.pass.value, { calm, width });
    return { transform: [{ translateX: m.front.value === slot ? edge - width : edge }] };
  });
  return <Animated.View style={[styles.floor, { top, height, backgroundColor: colour }, style]} />;
}

const styles = StyleSheet.create({
  wall: { position: "absolute", left: 0, right: 0, top: 0, overflow: "hidden" },
  disc: { position: "absolute", width: 2 * DISC, height: 2 * DISC, borderRadius: DISC },
  floor: { position: "absolute", left: 0, right: 0, borderTopWidth: 5, borderTopColor: paint.ink },
});
