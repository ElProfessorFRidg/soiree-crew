import { memo, useMemo, useRef, useSyncExternalStore } from "react";
import { PanResponder, StyleSheet, View, type NativeTouchEvent } from "react-native";
import Svg from "react-native-svg";
import { keepPoint, type DrawingTransport, type Picture, type StrokePoint } from "@crew/games";
import { newId } from "@/state/store";
import { StrokeLine } from "./PencilArt";
import type { Box } from "./layout";

/** Points closer than this share of the sheet are dropped: smoother lines, lighter events. */
const MIN_STEP = 0.004;

interface Props {
  transport: DrawingTransport;
  picture: Picture;
  colour: string;
  /** Of a line, as a share of the width of the sheet. */
  line: number;
  box: Box;
  enabled: boolean;
  label: string;
}

const within = (share: number) => Math.min(1, Math.max(0, share));

/**
 * The sheet itself (MOT-07). Only one finger draws, the first one down: a palm or a second hand leaves nothing.
 * Every movement becomes an event sent through the transport, and the picture is rebuilt from what comes back.
 */
export const InkSheet = memo(function InkSheet({ transport, picture, colour, line, box, enabled, label }: Props) {
  const strokes = useSyncExternalStore(picture.subscribe, picture.strokes, picture.strokes);
  const current = useRef<{ finger: string; id: string; last: StrokePoint } | null>(null);
  const now = useRef({ transport, colour, line, box, enabled });
  now.current = { transport, colour, line, box, enabled };

  const responder = useMemo(() => {
    const place = ({ locationX, locationY }: NativeTouchEvent): StrokePoint => ({ x: within(locationX / now.current.box.width), y: within(locationY / now.current.box.height) });
    const begin = (touch: NativeTouchEvent | undefined) => {
      if (!touch || current.current || !now.current.enabled) return;
      const point = place(touch);
      const id = newId();
      current.current = { finger: String(touch.identifier), id, last: point };
      now.current.transport.send({ type: "stroke.start", id, colour: now.current.colour, width: now.current.line, point });
    };
    const stop = () => {
      current.current = null;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => now.current.enabled,
      onMoveShouldSetPanResponder: () => now.current.enabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => begin(nativeEvent.changedTouches[0] ?? nativeEvent),
      onPanResponderStart: ({ nativeEvent }) => begin(nativeEvent.changedTouches[0]),
      onPanResponderMove: ({ nativeEvent }) => {
        const stroke = current.current;
        if (!stroke) return;
        // The turn ended under the finger: the line stops with it.
        if (!now.current.enabled) return stop();
        const touch = nativeEvent.touches.find((t) => String(t.identifier) === stroke.finger);
        if (!touch) return;
        const point = place(touch);
        if (!keepPoint(stroke.last, point, MIN_STEP)) return;
        stroke.last = point;
        now.current.transport.send({ type: "stroke.extend", id: stroke.id, points: [point] });
      },
      onPanResponderEnd: ({ nativeEvent }) => {
        if (nativeEvent.changedTouches.some((t) => String(t.identifier) === current.current?.finger)) stop();
      },
      onPanResponderRelease: stop,
      onPanResponderTerminate: stop,
    });
  }, []);

  return (
    <View style={[styles.sheet, { left: box.x, top: box.y, width: box.width, height: box.height }]} accessible accessibilityRole="image" accessibilityLabel={label} {...responder.panHandlers}>
      <Svg width={box.width} height={box.height} style={StyleSheet.absoluteFill} pointerEvents="none">
        {strokes.map((stroke) => (
          <StrokeLine key={stroke.id} stroke={stroke} width={box.width} height={box.height} />
        ))}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({ sheet: { position: "absolute", overflow: "hidden", borderRadius: 6 } });
