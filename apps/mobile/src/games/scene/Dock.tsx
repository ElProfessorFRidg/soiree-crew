import { memo, useLayoutEffect, useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { duration } from "@crew/design-tokens";
import { easings } from "@/motion/easing";
import type { NameGrid as GridLayout } from "./bomb/layout";
import { paint, personTones } from "./colours";
import { P, picture } from "./draw";
import { DOCK_WIDTH } from "./frame";
import { fitSize, FONT, textWidth } from "./metrics";

export { DOCK_WIDTH };
const SIDE = 16;
const DEPTH = 4;
/** Under the screen: what shows when the dock comes down from a taller one. */
const SPARE = 420;

/** Full width, in the darkest tone of whoever holds the object, with one line of ink on top. */
export function Dock({ height, colour, padding, fade = 0, children }: { height: number; colour: string; padding: number; /** ms to go from one colour to the next. */ fade?: number; children?: ReactNode }) {
  const last = useRef(height);
  const lift = useSharedValue(0);
  useLayoutEffect(() => {
    if (last.current === height) return;
    lift.value = fade > 0 ? height - last.current : 0;
    lift.value = withTiming(0, { duration: fade > 0 ? 260 : 0, easing: easings.out });
    last.current = height;
  }, [height]);
  const ground = useAnimatedStyle(() => ({ backgroundColor: fade > 0 ? withTiming(colour, { duration: fade }) : colour, transform: [{ translateY: lift.value }] }), [colour, fade]);
  return (
    <Animated.View style={[styles.dock, { height: height + SPARE }, ground]} pointerEvents="box-none">
      <View style={styles.lip} />
      <View style={[styles.inner, { paddingTop: padding }]}>{children}</View>
    </Animated.View>
  );
}

export const DockRow = ({ children }: { children: ReactNode }) => <View style={styles.row}>{children}</View>;
export const DockLine = ({ children }: { children?: ReactNode }) => <View style={styles.line}>{children}</View>;

interface Look {
  face: string;
  edge: string;
  text: string;
  wait: string;
  /** For a face as dark as the dock. */
  rim?: string;
}
const LOOK = {
  main: { face: paint.amber, edge: paint.amberEdge, text: paint.ink, wait: "#A07A33" },
  secondary: { face: paint.slate, edge: paint.slateEdge, text: paint.cream, wait: "#37443F" },
  red: { face: "#BE3A2A", edge: "#7E2218", text: paint.cream, wait: "#6E3129" },
  water: { face: "#8CCBEA", edge: "#4F93B8", text: paint.ink, wait: "#4A6B7B" },
  coral: { face: paint.coral, edge: "#B8402F", text: paint.ink, wait: "#7E4238" },
  black: { face: "#161D1B", edge: "#4E5A56", text: paint.cream, wait: "#161D1B", rim: paint.cream },
} as const satisfies Record<string, Look>;
const ARROW = { up: "M12 23V4M3 13L12 3.5L21 13", down: "M12 3V22M3 13L12 22.500L21 13" } as const;

interface SinkProps {
  label: string;
  onPress: () => void;
  height: number;
  /** Width there is for the label. */
  room: number;
  kind?: keyof typeof LOOK;
  arrow?: keyof typeof ARROW;
  /** Down, and deaf: a tap now would be the last one again. */
  held?: boolean;
  /** Dimmed as well: something is counting down. */
  waiting?: boolean;
  big?: boolean;
  accessibilityLabel?: string;
  /** What the button does right now. A touch that began on another step was meant for that one. */
  step?: string;
}

/** The label never leaves its button: it shrinks a little, then takes two lines. */
export const secondaryWidth = (label: string, big = false) => Math.max(112, textWidth(label, "bold", big ? 24 : 20) + 40);

/** A thick button: it sinks under the finger, and stays down while it is locked. */
export function SinkButton({ label, onPress, height, room, kind = "main", arrow, held = false, waiting = false, big = false, accessibilityLabel, step }: SinkProps) {
  const began = useRef<{ step: string | undefined } | null>(null);
  const look: Look = LOOK[kind];
  const wide = kind !== "secondary";
  const down = useSharedValue(0);
  const sink = useAnimatedStyle(() => ({ transform: [{ translateY: held ? DEPTH : down.value }] }));
  const largest = big ? 24 : 20;
  const size = wide ? Math.max(largest - 3, Math.floor(fitSize(label, "bold", largest, room - (arrow ? 34 : 0)))) : largest;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: held, busy: waiting }}
      disabled={held}
      onPressIn={() => {
        began.current = { step };
        down.value = withTiming(DEPTH, { duration: duration.press / 2 });
      }}
      onPressOut={() => {
        down.value = withTiming(0, { duration: duration.press });
      }}
      onPress={() => {
        // No touch at all behind a screen reader's activation.
        const same = !began.current || began.current.step === step;
        began.current = null;
        if (same) onPress();
      }}
      style={[{ height: height + DEPTH }, wide ? styles.main : { width: secondaryWidth(label, big) }]}
    >
      <View style={[styles.edge, { height, backgroundColor: look.edge }]} />
      <Animated.View style={[styles.face, { height, backgroundColor: waiting ? look.wait : look.face }, look.rim ? { borderWidth: 2.5, borderColor: look.rim } : null, sink]}>
        {arrow ? picture(24, 26, null, P(ARROW[arrow], null, look.text, 4)) : null}
        <Text style={[styles.label, { color: look.text, fontSize: size, lineHeight: Math.round(size * 1.18) }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** Two or three words under the main button, on the dock itself. */
export function DockLink({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.link, { opacity: pressed || disabled ? 0.6 : 1 }]}>
      <Text style={styles.linkText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15}>
        {label}
      </Text>
    </Pressable>
  );
}

/** What a line of the dock is about. */
export const DockTitle = ({ children }: { children: string }) => (
  <Text style={[styles.picksTitle, styles.shrinks]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>
    {children}
  </Text>
);

/** In the button's place when the next move is made on the drawing itself. */
export function DockSay({ height, children }: { height: number; children: string }) {
  return (
    <View style={[styles.say, { height: height + DEPTH }]}>
      <Text style={styles.sayText} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.2} lineBreakStrategyIOS="push-out" textBreakStrategy="balanced" accessibilityLiveRegion="polite">
        {children}
      </Text>
    </View>
  );
}

export function DockNote({ children }: { children: string }) {
  return (
    <Text style={styles.note} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>
      {children}
    </Text>
  );
}

/** "puis Malik": who comes next, their name in their colour. The whole line opens the list of players. */
export function ThenLine({ template, personId, name, onPress, hint }: { template: string; personId: string; name: string; onPress: () => void; hint: string }) {
  const [before = "", after = ""] = template.split("{name}");
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${before}${name}${after}. ${hint}`} onPress={onPress} style={styles.then}>
      <Text style={styles.thenText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.15}>
        {before}
        <Text style={{ color: personTones(personId).band }}>{`${name}${after}`}</Text>
      </Text>
    </Pressable>
  );
}

interface GridProps {
  /** None when what holds the names already says it. */
  title?: string;
  /** Table order, always: nobody has to look for their own name twice. */
  players: readonly { id: string; name: string }[];
  /** Whoever cannot be picked keeps their place, in outline, so that nobody else moves. */
  holderId: string;
  grid: GridLayout;
  width: number;
  held: boolean;
  label: (name: string) => string;
  onPick: (id: string) => void;
}

export const NamePicker = memo(function NamePicker({ title, players, holderId, grid, width, held, label, onPick }: GridProps) {
  const room = Math.min(width, DOCK_WIDTH) - 2 * SIDE;
  const rows: (typeof players)[] = [];
  for (let i = 0; i < players.length; i += grid.columns) rows.push(players.slice(i, i + grid.columns));
  return (
    <View style={[styles.picks, { gap: grid.gap }]}>
      {title ? (
        <Text style={styles.picksTitle} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>
          {title}
        </Text>
      ) : null}
      {rows.map((row) => {
        const free = room - (row.length - 1) * grid.gap;
        const shared = Math.min(grid.cell * 0.57, (free - row.length * 17) / Math.max(0.1, row.reduce((sum, p) => sum + textWidth(p.name, "numeral", 1), 0)));
        return (
          <View key={row.map((p) => p.id).join()} style={[styles.pickRow, { gap: grid.gap }]}>
            {row.map((person) => {
              const tones = personTones(person.id);
              const size = grid.byName ? shared : fitSize(person.name, "numeral", grid.cell * 0.62, free / row.length - 22);
              const grow = grid.byName ? textWidth(person.name, "numeral", shared) + 17 : 1;
              if (person.id === holderId)
                return (
                  <View key={person.id} style={[styles.pick, styles.empty, { height: grid.cell, flexGrow: grow, borderColor: tones.band }]}>
                    <Text style={{ fontFamily: FONT.numeral, fontSize: size, lineHeight: size * 1.15, color: tones.band }} numberOfLines={1} allowFontScaling={false}>
                      {person.name}
                    </Text>
                  </View>
                );
              return (
                <Pressable
                  key={person.id}
                  accessibilityRole="button"
                  accessibilityLabel={label(person.name)}
                  accessibilityState={{ disabled: held }}
                  disabled={held}
                  onPress={() => onPick(person.id)}
                  style={{ height: grid.cell, flexGrow: grow, flexBasis: 0, minWidth: 0 }}
                >
                  {({ pressed }) => (
                    <>
                      <View style={[styles.pickEdge, { height: grid.cell }]} />
                      <View style={[styles.pick, { height: grid.cell, backgroundColor: tones.band, borderColor: paint.ink, transform: [{ translateY: pressed || held ? DEPTH : 0 }] }]}>
                        <Text style={{ fontFamily: FONT.numeral, fontSize: size, lineHeight: size * 1.15, color: paint.ink }} numberOfLines={1} allowFontScaling={false}>
                          {person.name}
                        </Text>
                      </View>
                    </>
                  )}
                </Pressable>
              );
            })}
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  dock: { position: "absolute", left: 0, right: 0, bottom: -SPARE },
  lip: { position: "absolute", left: 0, right: 0, top: 0, height: 6, backgroundColor: paint.ink },
  inner: { width: "100%", maxWidth: DOCK_WIDTH, alignSelf: "center" },
  row: { flexDirection: "row", gap: 12, paddingHorizontal: SIDE },
  line: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: SIDE },
  main: { flex: 1, minWidth: 0 },
  edge: { position: "absolute", left: 0, right: 0, top: DEPTH, borderRadius: 18 },
  face: { borderRadius: 18, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  label: { flexShrink: 1, fontFamily: FONT.bold, textAlign: "center" },
  then: { height: 44, flexShrink: 1, justifyContent: "center" },
  thenText: { fontFamily: "Archivo-Heading", fontSize: 22, lineHeight: 27, color: paint.softCream },
  link: { height: 44, flexShrink: 1, justifyContent: "center" },
  linkText: { fontFamily: FONT.bold, fontSize: 17, lineHeight: 22, color: paint.cream },
  say: { flex: 1, justifyContent: "center", paddingHorizontal: 12 },
  sayText: { fontFamily: FONT.title, fontSize: 21, lineHeight: 26, textAlign: "center", color: paint.cream },
  note: { fontFamily: FONT.body, fontSize: 16, lineHeight: 21, color: paint.softCream },
  picks: { paddingHorizontal: SIDE },
  picksTitle: { fontFamily: FONT.bold, fontSize: 17, lineHeight: 22, color: paint.cream },
  shrinks: { flexShrink: 1 },
  pickRow: { flexDirection: "row" },
  pickEdge: { position: "absolute", left: 0, right: 0, top: DEPTH, borderRadius: 10, backgroundColor: paint.ink },
  pick: { minWidth: 0, borderWidth: 3.5, borderRadius: 10, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  empty: { flexBasis: 0, opacity: 0.5, backgroundColor: "transparent" },
});
