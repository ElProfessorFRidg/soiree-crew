import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path, Text as SvgText } from "react-native-svg";
import { useGameT } from "../i18n";
import { unitOf, type Payer } from "../ui/penalties";
import { paint, personTones } from "./colours";
import { CAP, FONT, fitSize, textWidth, wrapText } from "./metrics";

/** A glass of water, never a number of sips, for someone who has had enough. */
export function Glass({ height }: { height: number }) {
  return (
    <View>
      <Svg width={(height * 60) / 84} height={height} viewBox="0 0 60 84">
        <Path d="M5 5H55L48 79H12Z" fill="#DDF0F8" />
        <Path d="M9.5 27C18 21 25 32 34 27C41 23 46 26 50.8 28L46 76H14Z" fill="#2E8FC4" />
        <Path d="M33 76H46L50.8 28C48 26.5 45 25.5 42 25.5Z" fill="#1F6A96" />
        <Path d="M16 35L19 68" stroke="#BFE3F4" strokeWidth={5} strokeLinecap="round" />
        <Path d="M5 5H55L48 79H12Z" fill="none" stroke={paint.ink} strokeWidth={6} strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

export const numberWidth = (count: string, size: number) => Math.ceil(textWidth(count, "numeral", size)) + 2;

/** The number as big as the hand that shows it. */
export function Count({ count, size }: { count: string; size: number }) {
  const width = numberWidth(count, size);
  const height = Math.ceil(size * CAP.numeral) + 2;
  return (
    <View>
      <Svg width={width} height={height}>
        <SvgText x={width / 2} y={height - 1} fontFamily={FONT.numeral} fontSize={size} textAnchor="middle" fill={paint.red}>
          {count}
        </SvgText>
      </Svg>
    </View>
  );
}

/** The largest size at which the words hold on so many lines, and those lines. */
export function setWords(text: string, room: number, largest: number, smallest: number, most: number): { size: number; lines: string[] } {
  for (let size = largest; size > smallest; size -= 1) {
    const lines = wrapText(text, "title", size, room);
    if (lines.length <= most && lines.every((line) => textWidth(line, "title", size) <= room)) return { size, lines };
  }
  return { size: smallest, lines: wrapText(text, "title", smallest, room) };
}

export function Words({ text, room, largest, smallest, most, colour = paint.ink }: { text: string; room: number; largest: number; smallest: number; most: number; colour?: string }) {
  const { size, lines } = setWords(text, room, largest, smallest, most);
  return (
    <Text style={[styles.words, { fontSize: size, lineHeight: size * 1.1, color: colour }]} allowFontScaling={false}>
      {lines.join("\n")}
    </Text>
  );
}

export interface RowsProps {
  payers: readonly Payer[];
  /** Width inside the paper. */
  inner: number;
  /** Adaptive levels 2 and 3. */
  big: boolean;
  /** The buttons are there but do nothing yet. */
  locked: boolean;
  /** Before the slip has landed there is no button to hit by mistake. */
  buttons: boolean;
  /** Where the line between the first two rows falls. */
  onSecondRow?: (y: number) => void;
}

/** One row per payer: name, number, "or a forfeit", and their own button. */
export function PayerRows({ payers, inner, big, locked, buttons, onSecondRow }: RowsProps) {
  const g = useGameT();
  const button = big ? { height: 64, size: 20, side: 20 } : { height: 44, size: 16, side: 14 };
  const nameSize = big ? 28 : 26;
  const buttonWidth = (label: string) => textWidth(label, "bold", button.size) + 2 * button.side;
  const amount = 54;
  // One line each only if every row holds on one line: two rows built differently would not compare.
  const roomFor = (payer: Payer) => {
    const lead = payer.offer.kind === "water_or_forfeit" ? 36 : numberWidth(payer.offer.kind === "sips_or_forfeit" ? String(payer.offer.sips) : "", amount);
    return inner - textWidth(payer.player.name, "numeral", nameSize) - 24 - lead - buttonWidth(g.t("penalty.drawForfeit")) - 30;
  };
  const wordsOf = (payer: Payer) => (payer.offer.kind === "sips_or_forfeit" ? unitOf(g, payer.offer.sips) : payer.label);
  const flat = payers.every((payer) => payer.offer.kind === "forfeit" || setWords(wordsOf(payer), roomFor(payer), 22, big ? 20 : 18, 2).lines.every((line, _, all) => all.length <= 2 && textWidth(line, "title", big ? 20 : 18) <= roomFor(payer)));

  return (
    <>
      {payers.map((payer, index) => {
        const { player, offer, forfeit } = payer;
        const act = payer.draw ?? payer.swap;
        const label = payer.draw ? g.t("penalty.drawForfeit") : g.t("penalty.otherOne");
        const lead = forfeit || offer.kind === "forfeit" ? 0 : (offer.kind === "sips_or_forfeit" ? numberWidth(String(offer.sips), amount) : 36) + 10;
        const nameRoom = inner - lead - (act ? buttonWidth(label) + 10 : 0) - 24;
        const tag = (
          <View style={[styles.name, { backgroundColor: personTones(player.id).band }]}>
            <Text style={{ fontFamily: FONT.numeral, fontSize: fitSize(player.name, "numeral", nameSize, nameRoom), color: paint.ink }} numberOfLines={1} allowFontScaling={false}>
              {player.name}
            </Text>
          </View>
        );
        const action =
          act && buttons ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={g.t(payer.draw ? "penalty.drawForfeitFor" : "penalty.anotherFor", { name: player.name })}
              disabled={locked}
              onPress={act}
              style={({ pressed }) => [styles.action, { height: button.height, paddingHorizontal: button.side, borderRadius: big ? 16 : 12, opacity: pressed ? 0.8 : 1 }]}
            >
              <Text style={[styles.actionLabel, { fontSize: button.size }]} numberOfLines={1} allowFontScaling={false}>
                {label}
              </Text>
            </Pressable>
          ) : (
            <View style={{ height: button.height, width: act ? buttonWidth(label) : 0, marginLeft: "auto" }} />
          );
        const figure = offer.kind === "sips_or_forfeit" ? <Count count={String(offer.sips)} size={amount} /> : offer.kind === "water_or_forfeit" ? <Glass height={flat ? 50 : 42} /> : null;
        const oneLine = flat && !forfeit;
        return (
          <View
            key={player.id}
            onLayout={index === 1 && onSecondRow ? (event) => onSecondRow(event.nativeEvent.layout.y + 1) : undefined}
            style={[styles.payer, index > 0 && styles.next, { minHeight: big ? 78 : 66 }]}
            accessibilityLiveRegion="polite"
          >
            {payer.why ? (
              <Text style={styles.why} maxFontSizeMultiplier={1.15}>
                {payer.why}
              </Text>
            ) : null}
            <View style={styles.payerRow} accessible={!act} accessibilityLabel={`${player.name}: ${forfeit ?? payer.label}`}>
              {tag}
              {forfeit ? null : figure}
              {oneLine ? <Words text={wordsOf(payer)} room={roomFor(payer)} largest={22} smallest={big ? 20 : 18} most={2} /> : null}
              {action}
            </View>
            {forfeit ? (
              <Text style={[styles.rowForfeit, big && styles.rowForfeitBig]} maxFontSizeMultiplier={1.15}>
                {forfeit}
              </Text>
            ) : oneLine || offer.kind === "forfeit" ? null : (
              <Words text={wordsOf(payer)} room={inner} largest={big ? 23 : 21} smallest={18} most={1} />
            )}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  words: { fontFamily: FONT.title, flexShrink: 1 },
  payer: { justifyContent: "center", paddingVertical: 6 },
  next: { borderTopWidth: 3, borderTopColor: paint.ink },
  why: { fontFamily: FONT.bold, fontSize: 16, lineHeight: 20, color: paint.ink, marginBottom: 3 },
  payerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { borderWidth: 3, borderColor: paint.ink, paddingHorizontal: 9, paddingVertical: 1, flexShrink: 0 },
  action: { marginLeft: "auto", backgroundColor: "#34403C", alignItems: "center", justifyContent: "center" },
  actionLabel: { fontFamily: FONT.bold, color: paint.cream },
  rowForfeit: { fontFamily: FONT.bold, fontSize: 17, lineHeight: 21, color: paint.ink, marginTop: 4 },
  rowForfeitBig: { fontSize: 20, lineHeight: 25 },
});
