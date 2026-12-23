import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import type { GameId } from "@crew/games";
import { useGameT } from "../i18n";
import type { ShellActions } from "../ui/GameShell";
import { bezier } from "./curves";
import { run } from "./clock";
import { paint, type GroundTones } from "./colours";
import { Dock } from "./Dock";
import type { SceneFrame } from "./frame";
import { SceneHeader } from "./SceneHeader";
import { useShellHeader } from "./useShellHeader";
import type { Scene } from "./useScene";

const FADE = 220;
const WIPE = 400;

interface GroundProps {
  colour: string;
  /** The new colour grows from here instead of fading in. */
  from?: { x: number; y: number } | null;
  /** No movement at all: one cut. */
  cut: boolean;
  frame: SceneFrame;
}

/** The colour behind everything: whose moment it is. The new one always covers the old one, nothing shows in between. */
function Ground({ colour, from, cut, frame }: GroundProps) {
  const [tones, setTones] = useState({ under: colour, over: colour, n: 0 });
  if (tones.over !== colour) setTones({ under: tones.over, over: colour, n: tones.n + 1 });
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: tones.under, overflow: "hidden" }]} pointerEvents="none">
      <Cover key={tones.n} colour={tones.over} from={from ?? null} cut={cut || tones.n === 0} frame={frame} />
    </View>
  );
}

const DISC = 300;

function Cover({ colour, from, cut, frame }: { colour: string; from: { x: number; y: number } | null; cut: boolean; frame: SceneFrame }) {
  // As it was when the colour arrived: a card that moves on must not pull the disc with it.
  const [centre] = useState(from);
  const clock = useSharedValue(cut ? WIPE : 0);
  useEffect(() => {
    if (!cut) run(clock, centre ? WIPE : FADE);
  }, []);
  const x = centre?.x ?? 0;
  const y = centre?.y ?? 0;
  const far = Math.hypot(Math.max(x, frame.width - x), Math.max(y, frame.height - y)) + 4;
  const fade = useAnimatedStyle(() => ({ opacity: Math.min(1, clock.value / FADE) }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: Math.max(0.001, (bezier(clock.value / WIPE, 0.35, 0.1, 0.4, 1) * far) / DISC) }] }));
  if (centre && !cut) return <Animated.View style={[styles.disc, { left: x - DISC, top: y - DISC, backgroundColor: colour }, grow]} />;
  return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colour }, fade]} />;
}

interface StageProps {
  scene: Scene;
  shell: ShellActions;
  gameId: GameId;
  /** The name of the game by default. */
  title?: string;
  status: string | null;
  /** See the header. */
  alone?: boolean;
  bare?: boolean;
  /** While somebody plays against the clock nobody reads the rules. */
  helpHidden?: boolean;
  tones: Pick<GroundTones, "wall">;
  dockColour: string;
  from?: { x: number; y: number } | null;
  /** The new ground is there at once: something else is already hiding the change. */
  snap?: boolean;
  /** Changes when the dock says something else: the new one rises. */
  dockKey: string;
  /** Null when what is drawn brings its own, as the end of a game does. */
  dock: ReactNode;
  /** What the drawing says, for a screen reader. */
  spoken: string | null;
  /** Under the drawing, still. */
  children: ReactNode;
  /** Over the dock: what flies out of the drawing. */
  front?: ReactNode;
}

/** Frame of the games that are one drawing: a ground in somebody's colour, the drawing, the dock, the header on top. */
export function Stage({ scene, shell, gameId, title, status, alone, bare, helpHidden = false, tones, dockColour, from, snap = false, dockKey, dock, spoken, children, front }: StageProps) {
  const g = useGameT();
  const { frame, calm, drunk } = scene;
  const header = useShellHeader(shell);
  const ink = useSharedValue<readonly number[]>([0, 0, 0, 0, 0]);
  const [first, setFirst] = useState(true);
  useLayoutEffect(() => setFirst(false), []);
  return (
    <View style={[StyleSheet.absoluteFill, styles.scene]}>
      <Ground colour={tones.wall} from={from} cut={calm || snap} frame={frame} />
      {spoken ? <View style={[styles.spoken, { top: frame.head, height: frame.room }]} pointerEvents="none" accessible accessibilityLiveRegion="assertive" accessibilityLabel={spoken} /> : null}
      {children}
      {dock === null ? null : (
        <Dock height={frame.dock} colour={dockColour} padding={frame.padding} fade={calm ? 0 : FADE}>
          <Animated.View key={dockKey} entering={calm || first ? undefined : FadeInDown.duration(140)}>
            {dock}
          </Animated.View>
        </Dock>
      )}
      {front}
      <SceneHeader top={frame.headTop} title={title ?? g.t(`games.${gameId}.name`)} status={status} alone={alone} bare={bare} ink={ink} drunk={drunk} helpHidden={helpHidden} {...header} />
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { backgroundColor: paint.ink, overflow: "hidden" },
  spoken: { position: "absolute", left: 0, right: 0 },
  disc: { position: "absolute", width: 2 * DISC, height: 2 * DISC, borderRadius: DISC },
});
