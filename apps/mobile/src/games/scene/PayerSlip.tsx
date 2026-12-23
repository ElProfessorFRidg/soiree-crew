import { useState } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Path } from "react-native-svg";
import { useGameT } from "../i18n";
import { unitOf, type Payer } from "../ui/penalties";
import { paint } from "./colours";
import { FONT } from "./metrics";
import { tagBack } from "./shapes";
import { Count, Glass, numberWidth, PayerRows, Words } from "./slipParts";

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

  return (
    <View style={[styles.slip, styles.many, { width: paper }]} onLayout={measure}>
      {background}
      <PayerRows payers={payers} inner={paper - 50} big={big} locked={locked} buttons={buttons} onSecondRow={(eyelet) => setBox((old) => ({ width: 0, height: 0, ...old, eyelet }))} />
    </View>
  );
}

const styles = StyleSheet.create({
  slip: { alignSelf: "center" },
  paper: { position: "absolute", left: -6, top: -6, overflow: "visible" },
  one: { minHeight: 112, flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 14, paddingLeft: 58, paddingRight: 34 },
  many: { paddingTop: 11, paddingBottom: 9, paddingLeft: 36, paddingRight: 14 },
  forfeit: { flex: 1, paddingRight: 26, fontFamily: FONT.title, fontSize: 23, lineHeight: 28, color: paint.ink },
  forfeitBig: { fontSize: 25, lineHeight: 30 },
});
