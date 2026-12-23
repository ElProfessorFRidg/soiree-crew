import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInLeft } from "react-native-reanimated";
import { scaled } from "@crew/design-tokens";
import type { Player } from "@crew/games";
import { Text as Words } from "@/ui/Text";
import { useGameT } from "../../i18n";
import { Sheet } from "../../ui/Sheet";
import { paint } from "../colours";
import { LEAVE } from "../leave";
import { FONT, textWidth } from "../metrics";
import { PersonBoard } from "../PersonBoard";
import type { Scene } from "../useScene";
import { KIND } from "./DeckArt";
import { RULE_EDGE, RULE_LINE, ruleButton, type DeckLayout } from "./layout";

/** The rule everybody plays under, above the deck. One tap, anywhere on it, when somebody broke it. */
export function RuleStrip({ scene, layout, text, held, onPress }: { scene: Scene; layout: DeckLayout; text: string; held: boolean; onPress: () => void }) {
  const g = useGameT();
  const { drunk, calm } = scene;
  const { x, y, width, height, size: letters } = layout.strip;
  const label = g.t("games.bigDeck.brokeShort");
  const size = ruleButton(drunk, scene.frame.low);
  const button = textWidth(label, "bold", size) + 26;
  return (
    <Animated.View entering={calm ? undefined : FadeInLeft.duration(scaled(180)).delay(scaled(280))} exiting={calm ? undefined : LEAVE.up} style={[styles.layer, { left: x, top: y, width, height }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${g.t("games.bigDeck.activeRule")}. ${text}`} accessibilityHint={g.t("games.bigDeck.brokeRule")} accessibilityState={{ disabled: held }} disabled={held} onPress={onPress} style={styles.fill}>
        {({ pressed }) => (
          <View style={styles.strip}>
            <View style={styles.edge} />
            <Text style={[styles.text, { fontSize: letters, lineHeight: letters * RULE_LINE }]} allowFontScaling={false}>
              {text}
            </Text>
            <View style={[styles.button, { width: button, opacity: pressed ? 0.75 : 1 }]}>
              <Text style={[styles.label, { fontSize: size }]} allowFontScaling={false}>
                {label}
              </Text>
            </View>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

interface SheetProps {
  scene: Scene;
  visible: boolean;
  text: string;
  players: readonly Player[];
  onClose: () => void;
  onPick: (id: string) => void;
}

export function RuleSheet({ scene, visible, text, players, onClose, onPick }: SheetProps) {
  const g = useGameT();
  const { frame, drunk, calm } = scene;
  const width = (Math.min(frame.width, 760) - 2 * 20 - 10) / 2;
  return (
    <Sheet visible={visible} title={g.t("games.bigDeck.whoBroke")} onClose={onClose}>
      <Words>{text}</Words>
      <View style={styles.names}>
        {players.map((p) => (
          <PersonBoard key={p.id} id={p.id} name={p.name} width={width} height={drunk ? 64 : 52} largest={34} held={false} label={p.name} calm={calm} onPress={onPick} />
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  fill: { flex: 1 },
  strip: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: RULE_EDGE + 10, paddingRight: 6, borderWidth: 3.5, borderRadius: 8, borderColor: paint.ink, backgroundColor: paint.cream, overflow: "hidden" },
  edge: { position: "absolute", left: 0, top: 0, bottom: 0, width: RULE_EDGE, borderRightWidth: 3.5, borderColor: paint.ink, backgroundColor: KIND.rule },
  text: { flex: 1, fontFamily: FONT.bold, color: paint.ink },
  button: { height: "78%", maxHeight: 56, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: paint.slate },
  label: { fontFamily: FONT.bold, color: paint.cream },
  names: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});
