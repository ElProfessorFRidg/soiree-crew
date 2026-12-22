import { memo, useMemo, useState, type ReactNode } from "react";
import { Image, PixelRatio, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { MAP_TILE_SIZE as TILE, mapTiles, MAX_MAP_ZOOM as MAX_ZOOM, MIN_MAP_ZOOM as MIN_ZOOM, project, unproject, type LatLng, type MapTile } from "@/motion/math/map";
import { useTheme } from "@/theme";
import { Text } from "@/ui/Text";

export { fitRegion, regionAround, type LatLng } from "@/motion/math/map";

// Raster tile map with no native map SDK and no key: Esri World Dark Gray at night, OpenStreetMap by day
// (docs/adr/0003-maps.md). Both need their attribution on screen.
// Gestures move a transformed layer on the UI thread; tiles are recomputed only when a gesture ends.

export interface MapMarker extends LatLng {
  id: string;
  render: () => ReactNode;
}

interface Props {
  center: LatLng;
  zoom: number;
  markers: MapMarker[];
  onRegionChange: (center: LatLng, zoom: number) => void;
  height: number;
  accessibilityLabel: string;
}

const NIGHT_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray";
type TileSource = "Base" | "Reference" | "Day";

function tileUri({ zoom, column, row }: MapTile, source: TileSource): string {
  return source === "Day" ? `https://tile.openstreetmap.org/${zoom}/${column}/${row}.png` : `${NIGHT_TILES}_${source}/MapServer/tile/${zoom}/${row}/${column}`;
}

const Tiles = memo(function Tiles({ tiles, source }: { tiles: MapTile[]; source: TileSource }) {
  return tiles.map((tile) => (
    <Image key={tile.key} source={{ uri: tileUri(tile, source) }} style={{ position: "absolute", left: tile.x, top: tile.y, width: tile.size, height: tile.size }} />
  ));
});

export function TileMap({ center, zoom, markers, onRegionChange, height, accessibilityLabel }: Props) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scale = useSharedValue(1);
  const z = Math.round(zoom);
  const origin = project(center, z);

  const commit = (dx: number, dy: number, s: number) => {
    // New centre: the point that the gesture moved under the middle of the map.
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + Math.log2(s)));
    const roundedZoom = Math.round(nextZoom);
    const factor = 2 ** (roundedZoom - z);
    const cx = (origin.x - dx / s) * factor;
    const cy = (origin.y - dy / s) * factor;
    tx.value = 0;
    ty.value = 0;
    scale.value = 1;
    onRegionChange(unproject(cx, cy, roundedZoom), roundedZoom);
  };

  const pan = usePanGesture({
    onUpdate: (event) => {
      "worklet";
      tx.value = event.translationX;
      ty.value = event.translationY;
    },
    onDeactivate: () => {
      "worklet";
      runOnJS(commit)(tx.value, ty.value, scale.value);
    },
  });
  const pinch = usePinchGesture({
    onUpdate: (event) => {
      "worklet";
      scale.value = Math.max(0.25, Math.min(4, event.scale));
    },
    onDeactivate: () => {
      "worklet";
      runOnJS(commit)(tx.value, ty.value, scale.value);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch);

  const layer = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  const night = theme.name === "dark";
  const { lat, lng } = center;
  const layers = useMemo(() => {
    const at = { lat, lng };
    return {
      ground: mapTiles(at, z, width, height, { ring: 1 }),
      // The night tiles come in one size, blurred by a phone's dense screen: deeper ones go on top, in view only.
      sharp: night && PixelRatio.get() >= 2 && z < MAX_ZOOM ? mapTiles(at, z, width, height, { detail: 1 }) : [],
      names: night ? mapTiles(at, z, width, height, { ring: 1 }) : [],
    };
  }, [width, height, lat, lng, z, night]);
  const ground = night ? "Base" : "Day";

  return (
    <View
      style={[styles.box, { height, backgroundColor: theme.surface2 }]}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <GestureDetector gesture={gesture}>
        <Animated.View style={[StyleSheet.absoluteFill, layer]}>
          <Tiles tiles={layers.ground} source={ground} />
          <Tiles tiles={layers.sharp} source="Base" />
          {night ? <View style={styles.tint} pointerEvents="none" /> : null}
          <Tiles tiles={layers.names} source="Reference" />
          {width
            ? markers.map((marker) => {
                const point = project(marker, z);
                const world = TILE * 2 ** z;
                let offsetX = point.x - origin.x;
                // A pin just across the antimeridian is nearby, not one whole world away.
                if (offsetX > world / 2) offsetX -= world;
                if (offsetX < -world / 2) offsetX += world;
                return (
                  <View
                    key={marker.id}
                    style={[styles.marker, { left: offsetX + width / 2, top: point.y - origin.y + height / 2 }]}
                    pointerEvents="box-none"
                  >
                    {marker.render()}
                  </View>
                );
              })
            : null}
        </Animated.View>
      </GestureDetector>
      <View style={[styles.attribution, { backgroundColor: theme.surface }]} pointerEvents="none">
        <Text variant="tab" color={theme.textMuted}>
          {theme.name === "dark" ? "Esri, HERE, Garmin, © OpenStreetMap" : "© OpenStreetMap"}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden", borderRadius: 18 },
  // The night tiles are a neutral grey: this brings them to the slate of the app.
  tint: { position: "absolute", top: -TILE, right: -TILE, bottom: -TILE, left: -TILE, backgroundColor: "rgba(8, 46, 36, 0.24)" },
  marker: { position: "absolute", width: 0, height: 0, alignItems: "center", justifyContent: "center", overflow: "visible" },
  attribution: { position: "absolute", right: 0, bottom: 0, paddingHorizontal: 10, paddingVertical: 4, borderTopLeftRadius: 10 },
});
