import { useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import type { TruthDareKind } from "@crew/games";
import { useIdle } from "../clock";
import { bake, poseAt, type Key } from "../keys";
import { Part } from "../Part";
import type { SceneFrame } from "../frame";
import { Back, Chip, chipAt, Cracks, DARK, handleAt, Leaf, LIGHT, Openings, Paper, Plank, Plate, Posts, Remains, Rubble, Sign, Turning } from "./DoorArt";
import type { DoorsLayout } from "./layout";
import { comesOff, fliesOff, folds, goesIn, KNOCK, KNOCKS, lands, nailed, OPEN, SHARDS, shakes, shatters, shutter, sweptAway, swings, unfolds, unnailed, type Move, type Side } from "./steps";

const REST: readonly Key[] = [{ at: 0 }];
const KINDS = ["truth", "dare"] as const;
/** Three boards: how much each one leans, and where it is from the middle, in shares of its height. */
const BOARDS = [
  { turn: -9, y: -0.92 },
  { turn: 7, y: 0.98 },
  { turn: -2.5, y: 0 },
] as const;

export interface Sheet {
  kind: TruthDareKind;
  text: string;
}
interface Person {
  id: string;
  name: string;
}

interface Props {
  frame: SceneFrame;
  layout: DoorsLayout;
  move: Move;
  side: Side;
  /** The clock of this move. */
  clock: SharedValue<number>;
  person: Person;
  /** Whose name was on the lintel before, when it is another one. */
  before: Person | null;
  words: Readonly<Record<TruthDareKind, string>>;
  refused: string;
  /** A card that goes away on its own. */
  leaving: Sheet | null;
  /** Something may knock behind a door. */
  idle: boolean;
  /** Which one knocks. */
  knocks: Side;
}

/** Two doors with somebody's name over them. One opens, the other breaks; a refusal nails them both shut. */
export function Doorway({ frame, layout, move, side, clock, person, before, words, refused, leaving, idle, knocks }: Props) {
  const { width, base } = frame;
  const { door, sign, k, paper, planks } = layout;
  const knock = useSharedValue(KNOCK);
  useIdle(knock, idle, { length: KNOCK, first: 2_600, every: 4_200, times: 3 });
  const other: Side = side ? 0 : 1;
  const broken = move === "opens" || move === "refuses" || move === "shuts";
  const fill = useMemo((): readonly [string, string] => (broken ? (other ? [LIGHT, DARK] : [DARK, LIGHT]) : [LIGHT, LIGHT]), [broken, other]);

  const keys = useMemo(() => {
    const dx = door.x[side] + door.width / 2 - (paper.x + paper.width / 2);
    const dy = door.y + door.height / 2 - (paper.y + paper.height / 2);
    return {
      swings: swings(move, true),
      shutter: shutter(move, door.height),
      shakes: shakes(move, side),
      leaves: move === "refuses" ? goesIn(dx, dy) : fliesOff(width),
      shards: SHARDS.map((s, i) => shatters(s, i, door.height * 0.9)),
      off: comesOff(other),
      boards: BOARDS.map((_, i) => (move === "frees" ? unnailed(i, base - planks.y + 80) : nailed(i))),
      folds: folds(move === "shuts" ? 130 : 110),
      unfolds: unfolds(move === "shuts" ? 130 : 110),
      whole: [{ at: OPEN.hit - 1, o: 1 }, { at: OPEN.hit, o: 0 }] satisfies Key[],
      cracked: [{ at: OPEN.hit - 71, o: 0 }, { at: OPEN.hit - 70, o: 1 }, { at: OPEN.hit - 1, o: 1 }, { at: OPEN.hit, o: 0 }] satisfies Key[],
      apart: [{ at: OPEN.hit - 1, o: 0 }, { at: OPEN.hit, o: 1 }] satisfies Key[],
      // The wheel spins; the lock only rattles, a keyhole on its side would be a drawing mistake.
      turns: (side ? [{ at: 0, r: 0, ease: "inOut" }, { at: OPEN.hit, r: 280 }] : [0, 13, -13, 9, 0].map((r, i) => ({ at: i * 42, r }))) as readonly Key[],
    };
  }, [move, side, layout, width, base]);
  const handle = handleAt(door.width, door.height);
  const boarded = move === "refuses" || move === "frees";
  const signAt = [styles.point, { left: layout.x + layout.width / 2, top: sign.y + sign.height / 2 }];
  return (
    <Part clock={clock} keys={keys.shakes} style={styles.fill}>
      <Openings layout={layout} fill={fill} width={width} base={base} />
      {broken ? (
        <View style={[styles.at, { left: door.x[other], top: door.y }]}>
          <Part clock={clock} keys={move === "opens" ? keys.apart : REST}>
            <Remains side={other} width={door.width} height={door.height} />
          </Part>
        </View>
      ) : null}
      {([0, 1] as const).map((i) => {
        const chosen = broken && i === side;
        const falls = broken && i === other;
        return (
          <View key={i} style={[styles.at, { left: door.x[i], top: door.y, width: door.width, height: door.height, overflow: chosen || idle ? "visible" : "hidden" }, chosen && styles.front]}>
            <Part clock={clock} keys={falls ? (move === "opens" ? keys.whole : keys.shutter) : REST} style={styles.point}>
              <Hinged side={i} clock={clock} keys={chosen ? keys.swings : REST} knock={knock} knocks={idle && knocks === i} width={door.width} back={<Back kind={KINDS[i]} width={door.width} height={door.height} />}>
                <Leaf kind={KINDS[i]} word={words[KINDS[i]]} width={door.width} height={door.height} k={k} />
                <View style={[styles.point, { left: handle.x, top: handle.y }]}>
                  {i === 0 ? <Plate k={k} /> : null}
                  <View style={[styles.point, { top: i === 0 ? -30 * k : 0 }]}>
                    <Part clock={clock} keys={chosen && move === "opens" ? keys.turns : REST} style={styles.point}>
                      <Turning kind={KINDS[i]} k={k} />
                    </Part>
                  </View>
                </View>
              </Hinged>
            </Part>
            {falls && move === "opens" ? (
              <Part clock={clock} keys={keys.cracked}>
                <Cracks shards={SHARDS} width={door.width} height={door.height} />
              </Part>
            ) : null}
          </View>
        );
      })}
      <View style={[styles.at, styles.posts]}>
        <Posts layout={layout} width={width} base={base} />
      </View>
      <View style={[signAt, styles.sign]}>
        {before ? (
          <Part clock={clock} keys={keys.folds} style={styles.point}>
            <Sign id={before.id} name={before.name} width={layout.width} height={sign.height} />
          </Part>
        ) : null}
        <Part clock={clock} keys={before ? keys.unfolds : REST} style={styles.point}>
          <Sign id={person.id} name={person.name} width={layout.width} height={sign.height} />
        </Part>
      </View>
      {move === "opens" ? (
        <View style={[styles.at, styles.sign, { left: door.x[other], top: door.y }]}>
          {SHARDS.map((s, i) => {
            const at = chipAt(s, door.width, door.height);
            return (
              <View key={i} style={[styles.point, { left: at.x, top: at.y }]}>
                <Part clock={clock} keys={keys.shards[i]!} style={styles.point}>
                  <Chip shard={s} kind={KINDS[other]} width={door.width} height={door.height} dark={i % 3 === 1} />
                </Part>
              </View>
            );
          })}
          <View style={[styles.point, { left: handle.x, top: handle.y }]}>
            <Part clock={clock} keys={keys.off} style={styles.point}>
              {other === 0 ? <Plate k={k} /> : null}
              <View style={[styles.point, { top: other === 0 ? -30 * k : 0 }]}>
                <Turning kind={KINDS[other]} k={k} />
              </View>
            </Part>
          </View>
        </View>
      ) : null}
      {boarded ? (
        <View style={[styles.point, styles.boards, { left: width / 2, top: planks.y }]}>
          {BOARDS.map(({ turn, y }, i) => (
            <Part key={i} clock={clock} keys={keys.boards[i]!} style={styles.point}>
              <View style={[styles.point, { top: y * planks.height, transform: [{ rotate: `${turn}deg` }] }]}>
                <Plank i={i} width={planks.width * (i === 2 ? 1 : 0.97)} height={i === 2 ? planks.height : planks.height * 0.62} word={refused} />
              </View>
            </Part>
          ))}
        </View>
      ) : null}
      {leaving ? (
        <View style={[styles.point, styles.card, { left: paper.x + paper.width / 2, top: paper.y + paper.height / 2 }]}>
          <Part clock={clock} keys={keys.leaves} style={styles.point}>
            <View style={[styles.at, { left: -paper.width / 2, top: -paper.height / 2 }]}>
              <Paper kind={leaving.kind} word={words[leaving.kind]} text={leaving.text} box={paper} />
            </View>
          </Part>
        </View>
      ) : null}
      {broken ? (
        <View style={[styles.point, styles.rubble, { left: other ? layout.x + layout.width - 4 : layout.x + 4, top: base - 2 }]}>
          <Part clock={clock} keys={move === "opens" ? lands : sweptAway} style={styles.point}>
            <Rubble side={other} k={k} />
          </Part>
        </View>
      ) : null}
    </Part>
  );
}

/** Turns on its outer edge, towards the table. Past its edge it shows its other face. */
function Hinged({ side, clock, keys, knock, knocks, width, back, children }: { side: Side; clock: SharedValue<number>; keys: readonly Key[]; knock: SharedValue<number>; knocks: boolean; width: number; back: ReactNode; children: ReactNode }) {
  const tracks = useMemo(() => ({ swing: bake(keys), knock: bake(knocks ? KNOCKS : REST) }), [keys, knocks]);
  const way = side ? 1 : -1;
  const turned = useAnimatedStyle(() => {
    const angle = poseAt(tracks.swing, clock.value).r + poseAt(tracks.knock, knock.value).r;
    return { transform: [{ perspective: 760 }, { rotateY: `${way * angle}deg` }] };
  }, [tracks, clock, way]);
  const face = useAnimatedStyle(() => ({ opacity: poseAt(tracks.swing, clock.value).r > 90 ? 0 : 1 }), [tracks, clock]);
  const behind = useAnimatedStyle(() => ({ opacity: poseAt(tracks.swing, clock.value).r > 90 ? 1 : 0 }), [tracks, clock]);
  return (
    <Animated.View style={[styles.point, { left: side ? width : 0 }, turned]}>
      <View style={[styles.at, { left: side ? -width : 0, top: 0 }]}>
        <Animated.View style={[styles.at, behind]}>{back}</Animated.View>
        <Animated.View style={face}>{children}</Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  point: { position: "absolute", width: 0, height: 0 },
  at: { position: "absolute" },
  posts: { left: 0, top: 0, zIndex: 1 },
  front: { zIndex: 2 },
  sign: { zIndex: 3 },
  boards: { zIndex: 4 },
  card: { zIndex: 5 },
  rubble: { zIndex: 6 },
});
