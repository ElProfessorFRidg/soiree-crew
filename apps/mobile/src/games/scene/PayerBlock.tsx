import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { useGameT } from "../i18n";
import { unitOf, type Payer } from "../ui/penalties";
import { paint, personTones } from "./colours";
import { FONT, fitSize, textWidth } from "./metrics";
import { Count, Glass, numberWidth, PayerRows, Words } from "./slipParts";

/** The paper never crosses a tablet. */
export const BLOCK_WIDTH = 620;
const BORDER = 3.5;
const SIDE = 14;
/** From so many payers, those who take the same are one line. */
const CROWD = 4;
const SAME = 3;

interface Props {
  payers: readonly Payer[];
  /** Width there is for it. */
  width: number;
  /** Beyond, the paper scrolls. */
  maxHeight: number;
  /** Adaptive levels 2 and 3. */
  big: boolean;
  low: boolean;
  locked: boolean;
  /** Before the paper has landed there is no button to hit by mistake. */
  buttons: boolean;
  /** How many are at the table: when all of them pay it says "everyone". */
  seats: number;
  /** One payer whose name is already giant on the drawing, and whose "Gage" is in the dock. */
  alone?: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
}

/**
 * Who pays, how much, sips or a forfeit: the moment people argue about, so it reads the same in every game.
 * A name, a number, "or a forfeit", and one button each. Nobody's forfeit is ever just a picture.
 */
export function PayerBlock({ payers, width, maxHeight, big, low, locked, buttons, seats, alone = false, onLayout }: Props) {
  const g = useGameT();
  const [open, setOpen] = useState(false);
  const [tall, setTall] = useState(0);
  const who = payers.map((p) => p.player.id).join();
  useEffect(() => setOpen(false), [who]);
  const first = payers[0];
  if (!first) return null;
  const paper = Math.min(width, BLOCK_WIDTH);
  const inner = paper - 2 * (BORDER + SIDE);

  let body;
  const same = payers.filter((p) => p.offer.kind === "sips_or_forfeit" && !p.forfeit);
  const sips = same[0]?.offer.kind === "sips_or_forfeit" ? same[0].offer.sips : 0;
  const crowd = !open && payers.length >= CROWD && same.length >= SAME && same.every((p) => p.offer.kind === "sips_or_forfeit" && p.offer.sips === sips);
  if (alone && payers.length === 1) body = <Alone payer={first} inner={inner} big={big} low={low} />;
  else if (crowd) {
    const rest = payers.filter((p) => !same.includes(p));
    const label = g.t("penalty.forfeits");
    const size = 76;
    const words = inner - numberWidth(String(sips), size) - textWidth(label, "bold", big ? 20 : 17) - 28 - 28;
    body = (
      <>
        <View style={styles.crowd}>
          <Text style={styles.people} maxFontSizeMultiplier={1.15} accessibilityLiveRegion="assertive">
            {same.length === seats ? g.t("penalty.everyone") : g.plural("penalty.people", same.length)}
          </Text>
          <View style={styles.row}>
            <Count count={String(sips)} size={size} />
            <Words text={unitOf(g, sips)} room={words} largest={24} smallest={17} most={2} />
            {buttons ? (
              <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={locked} onPress={() => setOpen(true)} style={({ pressed }) => [styles.button, { height: big ? 64 : 44, opacity: pressed ? 0.8 : 1 }]}>
                <Text style={[styles.buttonLabel, big && styles.buttonBig]} allowFontScaling={false}>
                  {label}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.tags}>
            {same.map(({ player }) => (
              <View key={player.id} style={[styles.tag, { backgroundColor: personTones(player.id).band }]}>
                <Text style={[styles.tagName, { fontSize: fitSize(player.name, "numeral", payers.length > 8 ? 17 : 20, inner - 24) }]} numberOfLines={1} allowFontScaling={false}>
                  {player.name}
                </Text>
              </View>
            ))}
          </View>
        </View>
        {rest.length > 0 ? (
          <View style={styles.rest}>
            <PayerRows payers={rest} inner={inner} big={big} locked={locked} buttons={buttons} />
          </View>
        ) : null}
      </>
    );
  } else body = <PayerRows payers={payers} inner={inner} big={big} locked={locked} buttons={buttons} />;

  const scrolls = tall > maxHeight - 2 * BORDER;
  return (
    <View style={{ width: paper }} onLayout={onLayout}>
      <View style={styles.shadow} />
      <View style={styles.paper}>
        <ScrollView style={{ maxHeight: Math.max(80, maxHeight - 2 * BORDER) }} scrollEnabled={scrolls} showsVerticalScrollIndicator={scrolls} bounces={false} onContentSizeChange={(_, height) => setTall(height)} contentContainerStyle={styles.inside}>
          {body}
        </ScrollView>
      </View>
    </View>
  );
}

/** The drawing says who: here, only how much, as big as it can be. */
function Alone({ payer, inner, big, low }: { payer: Payer; inner: number; big: boolean; low: boolean }) {
  const g = useGameT();
  const { offer, forfeit, player } = payer;
  const minHeight = low ? 68 : 82;
  if (forfeit)
    return (
      <View style={[styles.alone, { minHeight }]} accessible accessibilityLiveRegion="assertive" accessibilityLabel={`${g.t("penalty.forfeitFor", { name: player.name })}. ${forfeit}`}>
        <Text style={[styles.forfeit, big && styles.forfeitBig]} maxFontSizeMultiplier={1.2}>
          {forfeit}
        </Text>
      </View>
    );
  const count = offer.kind === "sips_or_forfeit" ? String(offer.sips) : null;
  const size = low ? 78 : 92;
  const lead = count ? numberWidth(count, size) : 46;
  return (
    <View style={[styles.alone, { minHeight }]} accessible accessibilityLiveRegion="assertive" accessibilityLabel={`${player.name}: ${payer.label}`}>
      {count ? <Count count={count} size={size} /> : offer.kind === "water_or_forfeit" ? <Glass height={64} /> : null}
      <Words text={offer.kind === "sips_or_forfeit" ? unitOf(g, offer.sips) : payer.label} room={inner - lead - 16} largest={30} smallest={19} most={2} />
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: { position: "absolute", left: 5, right: -5, top: 8, bottom: -8, borderRadius: 8, backgroundColor: paint.ink, opacity: 0.32 },
  paper: { borderWidth: BORDER, borderColor: paint.ink, borderRadius: 8, backgroundColor: paint.cream, overflow: "hidden" },
  inside: { paddingHorizontal: SIDE, paddingVertical: 4 },
  alone: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 8 },
  forfeit: { flex: 1, fontFamily: FONT.title, fontSize: 22, lineHeight: 27, color: paint.ink },
  forfeitBig: { fontSize: 25, lineHeight: 30 },
  crowd: { paddingVertical: 8, gap: 8 },
  people: { fontFamily: FONT.title, fontSize: 22, lineHeight: 27, color: paint.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  button: { marginLeft: "auto", paddingHorizontal: 14, borderRadius: 12, backgroundColor: "#34403C", alignItems: "center", justifyContent: "center" },
  buttonLabel: { fontFamily: FONT.bold, fontSize: 17, color: paint.cream },
  buttonBig: { fontSize: 20 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { borderWidth: 3, borderColor: paint.ink, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 1 },
  tagName: { fontFamily: FONT.numeral, color: paint.ink },
  rest: { borderTopWidth: 3, borderTopColor: paint.ink },
});
