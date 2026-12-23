import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { paint, personTones } from "./colours";
import { FONT, fitSize } from "./metrics";

interface Props {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Largest size of the name. */
  largest?: number;
}

/** A painted board with a name on it, to look at: on a tower, on a car, thrown by an explosion. */
export const NamePlate = memo(function NamePlate({ id, name, width, height, largest = 60 }: Props) {
  const tones = personTones(id);
  const line = height < 34 ? 2.5 : 3.5;
  const pad = Math.min(14, width * 0.07);
  const size = fitSize(name, "numeral", Math.min(height * 0.7, largest), width - 2 * (pad + line));
  return (
    <View style={[styles.board, { width, height, borderWidth: line, paddingHorizontal: pad, backgroundColor: tones.band }]}>
      <View style={[styles.shade, { height: Math.min(7, height * 0.14), backgroundColor: tones.edge }]} />
      <Text style={{ fontFamily: FONT.numeral, fontSize: size, lineHeight: size * 1.12, color: paint.ink }} numberOfLines={1} allowFontScaling={false}>
        {name}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  board: { borderColor: paint.ink, borderRadius: 8, overflow: "hidden", justifyContent: "center" },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
