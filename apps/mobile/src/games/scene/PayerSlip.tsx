import { useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Path, Text as SvgText } from "react-native-svg";
import { useGameT } from "../i18n";
import { unitOf, type Payer } from "../ui/penalties";
import { paint, personTones } from "./colours";
import { CAP, FONT, fitSize, textWidth, wrapText } from "./metrics";
import { tagBack } from "./shapes";

/** Margins of the slip on the screen. */
export const SLIP_LEFT = 18;
export const SLIP_RIGHT = 22;

function Paper({ width, height, eyelet }: { width: number; height: number; eyelet?: number }) {
  const back = tagBack(width, height, eyelet);
  const z = back.burnScale;
  return (
    <Svg style={styles.paper} width={width + 12} height={height + 12} viewBox={`-6 -6 ${width + 12} ${height + 12}`} pointerEvents="none">
      <Defs>
        <ClipPath id="slipPaper">
          <Path d={back.outline} />
        </ClipPath>
      </Defs>
      <G transform="translate(3 6)">
        <Path d={back.outline} fill={paint.ink} stroke={paint.ink} strokeWidth={6} strokeLinejoin="round" />
      </G>
      <Path d={back.outline} fill={paint.cream} stroke={paint.ink} strokeWidth={6} strokeLinejoin="round" />
      <G clipPath="url(#slipPaper)">
        <Path d={back.burn} fill="none" stroke="#D9A066" strokeWidth={34 * z} strokeLinejoin="round" />
        <Path d={back.burn} fill="none" stroke="#8A4B22" strokeWidth={26 * z} strokeLinejoin="round" />
        <Path d={back.burn} fill="none" stroke={paint.ink} strokeWidth={eyelet ? 8 : 13} strokeLinejoin="round" />
      </G>
      <Path d={back.thread} fill="none" stroke={paint.ink} strokeWidth={8} strokeLinecap="round" />
      <Circle cx={back.eyelet.x} cy={back.eyelet.y} r={back.eyelet.r} fill={paint.coral} stroke={paint.ink} strokeWidth={3.5} />
      <Circle cx={back.eyelet.x} cy={back.eyelet.y} r={back.eyelet.r * 0.4} fill={paint.ink} />
      <Path d={back.thread} fill="none" stroke={paint.coral} strokeWidth={3.4} strokeLinecap="round" />
    </Svg>
  );
}

/** A glass of water, never a number of sips, for someone who has had enough. */
function Glass({ height }: { height: number }) {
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

const numberWidth = (count: string, size: number) => Math.ceil(textWidth(count, "numeral", size)) + 2;

/** The number as big as the hand that shows it. */
function Count({ count, size }: { count: string; size: number }) {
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
function setWords(text: string, room: number, largest: number, smallest: number, most: number): { size: number; lines: string[] } {
  for (let size = largest; size > smallest; size -= 1) {
    const lines = wrapText(text, "title", size, room);
    if (lines.length <= most && lines.every((line) => textWidth(line, "title", size) <= room)) return { size, lines };
  }
  return { size: smallest, lines: wrapText(text, "title", smallest, room) };
}

function Words({ text, room, largest, smallest, most }: { text: string; room: number; largest: number; smallest: number; most: number }) {
  const { size, lines } = setWords(text, room, largest, smallest, most);
  return (
    <Text style={[styles.words, { fontSize: size, lineHeight: size * 1.1 }]} allowFontScaling={false}>
      {lines.join("\n")}
    </Text>
  );
}

interface Props {
  payers: readonly Payer[];
  /** Width of the screen. */
  width: number;
  /** Adaptive levels 2 and 3. */
  big: boolean;
  /** The buttons are there but do nothing yet. */
  locked: boolean;
  /** Before the slip has landed there is no button to hit by mistake. */
  buttons: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
}

/**
 * Who pays, how much, sips or a forfeit: the moment people argue about, so it reads the same in every game.
 * One person: a big slip, their "Gage" button is in the dock. Several: one row each, each with its own button.
 */
export function PayerSlip({ payers, width, big, locked, buttons, onLayout }: Props) {
  const g = useGameT();
  const [box, setBox] = useState<{ width: number; height: number; eyelet?: number } | null>(null);
  const paper = Math.min(width - SLIP_LEFT - SLIP_RIGHT, 620);
  const many = payers.length > 1;
  const first = payers[0];
  if (!first) return null;

  const measure = (event: LayoutChangeEvent) => {
    const { width: w, height: h } = event.nativeEvent.layout;
    setBox((old) => ({ ...old, width: w, height: h }));
    onLayout?.(event);
  };
  const background = box?.width ? <Paper width={box.width} height={box.height} eyelet={many ? box.eyelet : undefined} /> : null;

  if (!many) {
    const count = first.offer.kind === "sips_or_forfeit" ? String(first.offer.sips) : null;
    const lead = count ? numberWidth(count, 104) : 60;
    return (
      <View style={[styles.slip, styles.one, { width: paper }]} onLayout={measure} accessible accessibilityLiveRegion="assertive" accessibilityLabel={first.forfeit ? `${g.t("penalty.forfeitFor", { name: first.player.name })}. ${first.forfeit}` : `${first.player.name}: ${first.label}`}>
        {background}
        {first.forfeit ? (
          <Text style={[styles.forfeit, big && styles.forfeitBig]} maxFontSizeMultiplier={1.2}>
            {first.forfeit}
          </Text>
        ) : first.offer.kind === "forfeit" ? null : (
          <>
            {count ? <Count count={count} size={104} /> : <Glass height={84} />}
            <Words text={count ? unitOf(g, first.offer.kind === "sips_or_forfeit" ? first.offer.sips : 1) : first.label} room={paper - 58 - 82 - 16 - lead} largest={34} smallest={20} most={count ? 2 : 3} />
          </>
        )}
      </View>
    );
  }

  const inner = paper - 50;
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
    <View style={[styles.slip, styles.many, { width: paper }]} onLayout={measure}>
      {background}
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
            onLayout={index === 1 ? (event) => setBox((old) => (old ? { ...old, eyelet: event.nativeEvent.layout.y + 1 } : { width: 0, height: 0, eyelet: event.nativeEvent.layout.y + 1 })) : undefined}
            style={[styles.payer, index > 0 && styles.next, { minHeight: big ? 78 : 66 }]}
            accessibilityLiveRegion="polite"
          >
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
    </View>
  );
}

const styles = StyleSheet.create({
  slip: { alignSelf: "center" },
  paper: { position: "absolute", left: -6, top: -6, overflow: "visible" },
  one: { minHeight: 112, flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 14, paddingLeft: 58, paddingRight: 34 },
  many: { paddingTop: 11, paddingBottom: 9, paddingLeft: 36, paddingRight: 14 },
  words: { fontFamily: FONT.title, color: paint.ink, flexShrink: 1 },
  forfeit: { flex: 1, paddingRight: 26, fontFamily: FONT.title, fontSize: 23, lineHeight: 28, color: paint.ink },
  forfeitBig: { fontSize: 25, lineHeight: 30 },
  payer: { justifyContent: "center", paddingVertical: 6 },
  next: { borderTopWidth: 3, borderTopColor: paint.ink },
  payerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { borderWidth: 3, borderColor: paint.ink, paddingHorizontal: 9, paddingVertical: 1, flexShrink: 0 },
  action: { marginLeft: "auto", backgroundColor: "#34403C", alignItems: "center", justifyContent: "center" },
  actionLabel: { fontFamily: FONT.bold, color: paint.cream },
  rowForfeit: { fontFamily: FONT.bold, fontSize: 17, lineHeight: 21, color: paint.ink, marginTop: 4 },
  rowForfeitBig: { fontSize: 20, lineHeight: 25 },
});
