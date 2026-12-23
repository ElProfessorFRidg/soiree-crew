import { useMemo } from "react";
import { useDerivedValue, type SharedValue } from "react-native-reanimated";
import { HEADER_HEIGHT } from "../frame";
import { headerSpots } from "../SceneHeader";
import { ropeTip, type BombLayout } from "./layout";
import { burnt, fireWave, leaveEdge, TIMES } from "./motion";
import type { BombMotion } from "./useBombMotion";

/** For each part of the header, 1 while what is behind it is amber or cream: the words turn to ink on that frame. */
export function useHeaderInk(m: BombMotion, layout: BombLayout, calm: boolean, drunk: boolean): SharedValue<readonly number[]> {
  const { width, headTop, radius, cx, floor } = layout;
  const spots = useMemo(() => headerSpots(width, drunk), [width, drunk]);
  const tip = useMemo(() => ropeTip(layout.rope.points, layout.rope.length * (1 - burnt(0, true, -1))), [layout]);
  const [tipX, tipY] = [tip.x, tip.y];
  const y = headTop + HEADER_HEIGHT / 2;
  const far = Math.hypot(width + 30, floor - tipY);
  return useDerivedValue<readonly number[]>(() =>
    spots.map((x) => {
      if (m.boom.value >= 0) {
        if (m.leave.value < 0) return m.boom.value >= (calm ? TIMES.fade / 2 : TIMES.hold) ? 1 : 0;
        if (m.leave.value >= TIMES.leave) return 0;
        if (calm) return m.leave.value < TIMES.leave * 0.4 ? 1 : 0;
        return x > leaveEdge(m.leave.value, { width, radius, cx }) - radius * 0.5 ? 1 : 0;
      }
      const t = m.light.value;
      if (calm || t < 0 || t >= TIMES.light) return 0;
      const wave = fireWave(t);
      const away = Math.hypot(x - tipX, y - tipY);
      return away < far * wave.amber && away >= far * wave.brick ? 1 : 0;
    }),
  );
}
