import { useEffect, useMemo, useState, type RefObject } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import { easings } from "@/motion/easing";
import { swipeDecision, swipeLabelOpacity, swipeTilt } from "@/motion/math/swipe";
import { play, run } from "../clock";
import { paint } from "../colours";
import { B, picture, T } from "../draw";
import type { Key } from "../keys";
import { textWidth } from "../metrics";
import { Part } from "../Part";
import type { Scene } from "../useScene";
import { Back, Face, Half, TearLine, type FaceSpec } from "./DeckArt";
import type { DeckLayout, Place } from "./layout";
import { DRAW, TEAR, TOSS, type Gone } from "./steps";

/** Lean of the deck, and of the card laid on it. */
export const LEAN = -4;
const LAID = 1.2;
export const SHADE = "rgba(10,16,14,0.26)";

const inOut = (t: number): number => {
  "worklet";
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};
const part = (t: number, from: number, to: number): number => {
  "worklet";
  return Math.max(0, Math.min(1, (t - from) / (to - from)));
};
/** How far up the card is, 0 to 1, while it turns over. */
const raised = (t: number): number => {
  "worklet";
  if (t < 150) return 1 - (1 - t / 150) ** 2;
  return 1 - part(t, 540, 650) ** 1.6;
};

export interface Swipe {
  enabled: boolean;
  right: string;
  left: string | null;
  /** Whether the card was taken. If not, it comes back. */
  onLeave: (side: "left" | "right", from: number) => boolean;
}

interface CardProps {
  scene: Scene;
  layout: DeckLayout;
  face: FaceSpec;
  swipe: Swipe;
}

/** The top card: it rises, turns over and lands crooked. Then it follows the finger. */
export function Card({ scene, layout, face, swipe }: CardProps) {
  const { calm, reduce } = scene;
  const { width, height } = layout.card;
  const { lift } = layout;
  const box = { width, height };
  const clock = useSharedValue(calm ? DRAW.length : 0);
  useEffect(() => play(clock, DRAW.length, calm), []);

  const pose = useAnimatedStyle(() => {
    const t = clock.value;
    const up = raised(t);
    const lean = LEAN + (LAID - LEAN) * inOut(Math.min(1, t / 560)) + up * 2 * Math.sin(part(t, 110, 550) * Math.PI);
    return { transform: [{ translateY: -lift * up + Math.sin(part(t, 650, DRAW.length) * Math.PI) * 4 }, { rotate: `${lean}deg` }, { scale: 1 + 0.06 * up }] };
  }, [lift]);
  const back = useAnimatedStyle(() => {
    const turn = inOut(part(clock.value, 110, 550)) * 180;
    return { opacity: turn < 90 ? 1 : 0, transform: [{ perspective: 2_800 }, { rotateY: `${-turn}deg` }] };
  });
  const front = useAnimatedStyle(() => {
    const turn = inOut(part(clock.value, 110, 550)) * 180;
    return { opacity: turn >= 90 ? 1 : 0, transform: [{ perspective: 2_800 }, { rotateY: `${180 - turn}deg` }] };
  });
  const edge = useAnimatedStyle(() => {
    const turn = inOut(part(clock.value, 110, 550)) * 180;
    return { opacity: turn > 1 && turn < 179 && Math.abs(Math.cos((turn * Math.PI) / 180)) < 0.09 ? 1 : 0 };
  });

  // --- the finger
  const x = useSharedValue(0);
  const busy = useSharedValue(false);
  const { enabled, right, left, onLeave } = swipe;
  const home = () => {
    busy.value = false;
    x.value = withTiming(0, { duration: scaled(220), easing: easings.out });
  };
  const leave = (side: "left" | "right", from: number) => {
    if (!onLeave(side, from)) home();
  };
  const pan = usePanGesture({
    enabled,
    activeOffsetX: [-12, 12],
    failOffsetY: [-18, 18],
    onUpdate: (event) => {
      "worklet";
      if (!busy.value) x.value = event.translationX;
    },
    onDeactivate: (event) => {
      "worklet";
      if (busy.value) return;
      const side = swipeDecision(x.value, event.velocityX, width);
      if (side) {
        busy.value = true;
        runOnJS(leave)(side, x.value);
      } else x.value = withTiming(0, { duration: 220, easing: easings.out });
    },
  });
  const dragged = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${reduce ? 0 : swipeTilt(x.value, width)}deg` }] }), [reduce, width]);
  const shadow = useAnimatedStyle(() => {
    const t = clock.value;
    const up = raised(t);
    const away = swipeLabelOpacity(x.value, width);
    const thin = Math.max(0.04, Math.abs(Math.cos(inOut(part(t, 110, 550)) * Math.PI)));
    return { transform: [{ translateX: 7 + 26 * up + 12 * away }, { translateY: 9 + 34 * up + 14 * away }, { rotate: `${LEAN + (LAID - LEAN) * inOut(Math.min(1, t / 560))}deg` }, { scaleX: thin }] };
  }, [width]);
  const saysRight = useAnimatedStyle(() => ({ opacity: x.value > 0 ? swipeLabelOpacity(x.value, width) : 0 }), [width]);
  const saysLeft = useAnimatedStyle(() => ({ opacity: x.value < 0 ? swipeLabelOpacity(x.value, width) : 0 }), [width]);
  const torn = useAnimatedStyle(() => ({ height: x.value < 0 ? swipeLabelOpacity(x.value, width) * height * 0.62 : 0 }), [width, height]);

  return (
    <GestureDetector gesture={pan}>
      <Animated.View collapsable={false} entering={reduce ? FadeIn.duration(150) : undefined} style={[styles.layer, { left: -width / 2, top: -height / 2 }, box, dragged]}>
        <Animated.View style={[styles.layer, box, { borderRadius: layout.card.radius, backgroundColor: SHADE }, shadow]} />
        <Animated.View style={[styles.layer, box, pose]}>
          {/* Each side turns alone in its own plane: two of them in one would cut through each other. */}
          {calm ? null : (
            <View collapsable={false} style={[styles.layer, box]}>
              <Animated.View style={[box, back]}>
                <Back card={layout.card} id={face.id} name={face.name} />
              </Animated.View>
            </View>
          )}
          <View collapsable={false} style={[styles.layer, box]}>
            <Animated.View style={[box, front]}>
              <Face layout={layout} face={face} />
            </Animated.View>
          </View>
          {calm ? null : <Animated.View style={[styles.edge, { left: width / 2 - 4, height: height - 4 }, edge]} />}
          {enabled ? (
            <>
              {left ? (
                <Animated.View style={[styles.torn, { width }, torn]}>
                  <TearLine card={layout.card} />
                </Animated.View>
              ) : null}
              <Animated.View style={[styles.layer, { left: 18, top: height * 0.44, transform: [{ rotate: "-7deg" }] }, saysRight]}>
                <Stamp text={right} colour="#1F6B43" size={height * 0.09} />
              </Animated.View>
              <Animated.View style={[styles.layer, { right: 18, top: height * 0.44 }, saysLeft]}>
                <Stamp text={left ?? right} colour={left ? paint.red : "#1F6B43"} size={height * 0.09} />
              </Animated.View>
            </>
          ) : null}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

function Stamp({ text, colour, size }: { text: string; colour: string; size: number }) {
  const width = textWidth(text, "numeral", size) + 34;
  const height = size * 1.35;
  return picture(width, height, null, B(2.5, 2.5, width - 5, height - 5, 8, colour, paint.ink, 4), T(width / 2, height / 2 + size * 0.36, text, "numeral", size, paint.cream, "middle"));
}

// --- how a card leaves

/** The halves of a refused card, where they come to rest. */
const HALVES = [
  { x: -15, y: -6, r: -5.5 },
  { x: 17, y: 10, r: 5 },
] as const;

const tearing = (side: 0 | 1, from: number, width: number): Key[] => {
  const to = HALVES[side];
  const s = side ? 1 : -1;
  const lean = from ? swipeTilt(from, width) + LAID : LAID;
  return [
    { at: 0, x: from, r: lean, ease: "inOut" },
    { at: 190, x: from * 0.6 + s * 36, y: side ? -8 : -22, r: lean + s * (side ? 8 : 10), s: 1.03, ease: "fall" },
    { at: 395, x: to.x * 1.15, y: to.y + 5, r: to.r * 1.2, s: 1, ease: "out" },
    { at: TEAR.length, x: to.x, y: to.y, r: to.r },
  ];
};

/** Refused: torn in two. The halves stay on the table while the one who refused takes. */
export function Torn({ scene, layout, face, from }: { scene: Scene; layout: DeckLayout; face: FaceSpec; from: RefObject<number> }) {
  const { calm, reduce } = scene;
  const { width, height } = layout.card;
  const [start] = useState(() => from.current);
  const clock = useSharedValue(calm ? TEAR.length : 0);
  useEffect(() => {
    if (!calm) run(clock, TEAR.length);
  }, []);
  const keys = useMemo(() => [tearing(0, start, width), tearing(1, start, width)] as const, [start, width]);
  return (
    <Animated.View entering={reduce ? FadeIn.duration(150) : undefined} style={styles.layer}>
      {([0, 1] as const).map((side) => (
        <Part key={side} clock={clock} keys={keys[side]} style={{ left: -width / 2, top: -height / 2, width, height }}>
          <Half layout={layout} face={face} side={side} />
        </Part>
      ))}
    </Animated.View>
  );
}

interface GoneProps {
  gone: Gone;
  face: FaceSpec;
  layout: DeckLayout;
  /** Of the drawing, not of the card. */
  width: number;
  /** Where the table was: the rule flies to its strip from there. */
  place: Place;
  from: RefObject<number>;
}

/** The card that leaves: thrown off the table, shrunk into the strip of the rule, or swept away with its pieces. */
export function Leaving({ gone, face, layout, width, place, from }: GoneProps) {
  const { card, strip } = layout;
  const [start] = useState(() => from.current);
  const clock = useSharedValue(0);
  const length = gone.way === "thrown" ? (start ? TOSS.swiped : TOSS.length) : gone.way === "noted" ? 340 : 200;
  useEffect(() => run(clock, length + 2), []);
  const box = { left: -card.width / 2, top: -card.height / 2, width: card.width, height: card.height };
  const lean = start ? swipeTilt(start, card.width) + LAID : LAID;
  const keys = useMemo((): Key[] => {
    const out = { at: length + 1, o: 0 };
    if (gone.way === "thrown") {
      const way = start < 0 ? -1 : 1;
      return [{ at: 0, x: start, r: lean }, ...(start ? [] : [{ at: 80, x: -14, r: -1.5, ease: "in" } as const]), { at: length, x: way * width * 1.25, y: -40, r: way * 26 }, out];
    }
    if (gone.way === "noted")
      return [
        { at: 0, x: start, r: lean, s: 1, ease: "out" },
        { at: 85, x: 0, y: -6, r: -3, s: 0.9, ease: "in" },
        { at: length, x: strip.x + 60 - place.x, y: strip.y + strip.height / 2 - place.y, r: -8, s: 0.1, o: 1 },
        out,
      ];
    return [{ at: 0, r: LAID, o: 1, ease: "in" }, { at: length, x: width, y: -30, r: 16, o: 0 }];
  }, []);
  const halves = useMemo(
    () => ([0, 1] as const).map((side): Key[] => [{ at: 0, ...HALVES[side], o: 1, ease: "in" }, { at: length, x: side ? 70 : -60, y: side ? 280 : 260, r: side ? 16 : -14, o: 0 }]),
    [],
  );
  if (gone.way === "torn")
    return ([0, 1] as const).map((side) => (
      <Part key={side} clock={clock} keys={halves[side]!} style={box}>
        <Half layout={layout} face={face} side={side} />
      </Part>
    ));
  return (
    <Part clock={clock} keys={keys} style={box}>
      <Face layout={layout} face={face} />
    </Part>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  edge: { position: "absolute", top: 2, width: 8, borderRadius: 2, borderWidth: 2.5, borderColor: paint.ink, backgroundColor: paint.creamShade },
  torn: { position: "absolute", left: 0, top: 0, overflow: "hidden" },
});
