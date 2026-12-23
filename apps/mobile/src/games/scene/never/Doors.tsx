import { memo, useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { easings } from "@/motion/easing";
import { Block } from "../Block";
import type { Key } from "../keys";
import { Part } from "../Part";
import type { Cell, TrapLayout } from "./layout";
import { blockFalls, blockReturns, FLAP_CLOSES, flapOpens } from "./steps";
import { Flap } from "./TrapdoorArt";

const REST: readonly Key[] = [{ at: 0 }];
const NUDGE: readonly Key[] = [0, 3, -1.2, 1.6, 0].map((r, i) => ({ at: i * 160, r }));
export const NUDGE_MS = 640;

interface DoorsProps {
  layout: TrapLayout;
  players: readonly { id: string; name: string }[];
  guilty: readonly string[];
  /** They are down there. */
  fallen: boolean;
  /** Who fell with the last card: they come back. */
  back: readonly string[];
  drop: SharedValue<number>;
  up: SharedValue<number>;
  nudge: SharedValue<number>;
  /** Whose latch rattles while the table hesitates. */
  nervous: number;
  calm: boolean;
}

/** A name on a flap each. Owning up takes the latch off, no more: everybody falls at the same time. */
export function Doors({ layout, players, guilty, fallen, back, drop, up, nudge, nervous, calm }: DoorsProps) {
  const { machine, cells, lip, flap } = layout;
  const falling = players.filter((p) => guilty.includes(p.id)).map((p) => p.id);
  return (
    <>
      {players.map((person, i) => {
        const cell = cells[i];
        if (!cell) return null;
        return (
          <Door
            key={person.id}
            cell={cell}
            id={person.id}
            name={person.name}
            flap={flap}
            loose={guilty.includes(person.id)}
            index={fallen ? falling.indexOf(person.id) : -1}
            count={falling.length}
            middle={machine.x + machine.width / 2}
            lip={lip}
            returns={back.includes(person.id)}
            drop={drop}
            up={up}
            nudge={i === nervous && !fallen ? nudge : null}
            calm={calm}
          />
        );
      })}
    </>
  );
}

interface DoorProps {
  cell: Cell;
  id: string;
  name: string;
  flap: number;
  loose: boolean;
  /** Its place among those who fall, -1 when it stays. */
  index: number;
  count: number;
  middle: number;
  lip: number;
  returns: boolean;
  drop: SharedValue<number>;
  up: SharedValue<number>;
  nudge: SharedValue<number> | null;
  calm: boolean;
}

const still = { reduceMotion: ReduceMotion.Never } as const;

const Door = memo(function Door({ cell, id, name, flap, loose, index, count, middle, lip, returns, drop, up, nudge, calm }: DoorProps) {
  const { block, tilt } = cell;
  const falls = index >= 0;
  const lean = useSharedValue(loose ? 1 : 0);
  useEffect(() => {
    if (calm || returns) lean.value = loose ? 1 : 0;
    else if (loose) lean.value = withSequence(withTiming(1.45, { duration: scaled(105), easing: Easing.in(Easing.quad), ...still }), withTiming(0.72, { duration: scaled(90), easing: easings.out, ...still }), withTiming(1, { duration: scaled(130), ...still }));
    else if (lean.value !== 0) lean.value = withSequence(withTiming(-0.16, { duration: scaled(125), easing: easings.out, ...still }), withTiming(0, { duration: scaled(55), ...still }));
  }, [loose, returns]);
  const hangs = useAnimatedStyle(() => ({ transform: [{ rotate: `${lean.value * tilt}deg` }] }), [tilt]);
  const own = useSharedValue(0);
  const flapKeys = useMemo(() => (falls ? flapOpens(tilt) : returns ? FLAP_CLOSES : REST), [falls, returns, tilt]);
  const blockKeys = useMemo(() => (falls ? blockFalls(cell, { middle, lip, index, count }) : returns ? blockReturns(block.height) : REST), [falls, returns, cell, middle, lip, index, count]);
  const clock = falls ? drop : up;
  return (
    <Animated.View style={[styles.point, { left: cell.x + 5, top: cell.y + block.height + 3 + flap / 2 }, falls && styles.over, hangs]}>
      <Part clock={nudge ?? own} keys={nudge ? NUDGE : REST} style={styles.point}>
        <Part clock={clock} keys={flapKeys} style={styles.point}>
          <View style={[styles.at, { left: -2, top: -flap / 2 - 4 }]}>
            <Flap width={cell.width - 8} height={flap} />
          </View>
        </Part>
        <Part clock={clock} keys={blockKeys} style={[styles.point, { left: block.width / 2 + 2, top: -block.height / 2 - flap / 2 - 1 }]}>
          <View style={[styles.at, { left: -block.width / 2, top: -block.height / 2 }]}>
            <Block id={id} name={name} width={block.width} height={block.height} size={block.name} />
          </View>
        </Part>
      </Part>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  point: { position: "absolute", width: 0, height: 0 },
  over: { zIndex: 2 },
  at: { position: "absolute" },
});
