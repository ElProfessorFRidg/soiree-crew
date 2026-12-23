import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";
import { AppleMaps } from "expo-maps";
import { useIsFocused } from "expo-router";
import { avatarColor, palette } from "@crew/design-tokens";
import { applePin } from "@/map/applePin";
import type { CrewMapProps } from "@/map/crewMapProps";
import { TileCrewMap } from "@/map/TileCrewMap";
import { appleZoom, sameView, zoomOfSpan, type LatLng } from "@/motion/math/map";
import { useEco } from "@/power/eco";
import { useTheme } from "@/theme";

// Apple's own map (docs/adr/0003-maps.md): no key, dark at night, drawn by the phone.

/** Before iOS 18 Apple's map does not say which pin was tapped: those phones keep the tile map. */
const HAS_APPLE_MAP = Number.parseInt(String(Platform.Version), 10) >= 18;
/** How long a move asked by the screen can take: camera events meanwhile are not the person's. */
const MOVE_MS = 1_000;

const Place = AppleMaps.PointOfInterestCategory;
/** What helps on a night out; the shops and offices stay out of the way of the crew's pins. */
const PLACES = [Place.NIGHTLIFE, Place.BREWERY, Place.WINERY, Place.DISTILLERY, Place.MUSIC_VENUE, Place.RESTAURANT, Place.CAFE, Place.PUBLIC_TRANSPORT, Place.PARK, Place.LANDMARK];

export function CrewMap(props: CrewMapProps) {
  return HAS_APPLE_MAP ? <AppleCrewMap {...props} /> : <TileCrewMap {...props} />;
}

function AppleCrewMap(props: CrewMapProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  return (
    <View
      style={{ height: props.height, borderRadius: 18, overflow: "hidden", backgroundColor: theme.surface2 }}
      onLayout={(event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width))}
      accessibilityLabel={props.accessibilityLabel}
    >
      {width ? <AppleMap {...props} width={width} /> : null}
    </View>
  );
}

function AppleMap({ center, zoom, width, height, onRegionChange, venues, friends, mine, selectedId, onSelect, onFriend }: CrewMapProps & { width: number }) {
  const theme = useTheme();
  const eco = useEco((state) => state.eco);
  const focused = useIsFocused();
  const map = useRef<AppleMaps.MapView>(null);
  const camera = (at: LatLng, z: number) => ({ coordinates: { latitude: at.lat, longitude: at.lng }, zoom: appleZoom(at, z, width, height) });
  const [opening] = useState(() => camera(center, zoom));

  // Where the map is, or is going. The screen moves it only when it asks for somewhere else.
  const shown = useRef({ center, zoom });
  const quietUntil = useRef(Date.now() + MOVE_MS);
  const { lat, lng } = center;
  useEffect(() => {
    const next = { center: { lat, lng }, zoom };
    if (sameView(shown.current, next)) return;
    shown.current = next;
    quietUntil.current = Date.now() + MOVE_MS;
    void map.current?.setCameraPosition(camera(next.center, zoom));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng, zoom, width, height]);

  // A pin picked in the list grows on the map too, and closing its card lets it be tapped again.
  useEffect(() => {
    map.current?.selectMarker(selectedId ?? undefined, { moveCamera: false });
  }, [selectedId]);

  const markers = useMemo(() => venues.map((venue) => ({ id: venue.id, coordinates: { latitude: venue.lat, longitude: venue.lng }, ...applePin(venue) })), [venues]);
  // People are name tags in their own colour, so nobody takes them for a bar.
  const annotations = useMemo(
    () =>
      friends.map((friend) => ({
        id: friend.userId,
        coordinates: { latitude: friend.lat, longitude: friend.lng },
        text: friend.name,
        textColor: palette.accent.onAccent,
        backgroundColor: avatarColor(friend.userId),
      })),
    [friends],
  );

  return (
    <AppleMaps.View
      ref={map}
      style={{ width, height }}
      cameraPosition={opening}
      colorScheme={theme.name === "dark" ? AppleMaps.MapColorScheme.DARK : AppleMaps.MapColorScheme.LIGHT}
      properties={{
        mapType: AppleMaps.MapType.STANDARD,
        elevation: eco ? AppleMaps.MapStyleElevation.FLAT : AppleMaps.MapStyleElevation.REALISTIC,
        pointsOfInterest: { including: PLACES },
        // Apple's blue dot reads the position by itself: only once it is allowed, and only on screen.
        isMyLocationEnabled: Boolean(mine) && focused,
      }}
      uiSettings={{ compassEnabled: true, myLocationButtonEnabled: false, scaleBarEnabled: false, togglePitchEnabled: false }}
      markers={markers}
      annotations={annotations}
      onMarkerClick={({ id }) => {
        const venue = venues.find((one) => one.id === id);
        // Also fired by the selection above, for the venue that is already open.
        if (venue && id !== selectedId) onSelect(venue);
      }}
      onAnnotationClick={({ id }) => {
        map.current?.selectAnnotation(undefined, { moveCamera: false });
        if (id) onFriend(id);
      }}
      onMapClick={() => {
        if (selectedId) onSelect(null);
      }}
      onCameraMove={({ coordinates, longitudeDelta }) => {
        const { latitude, longitude } = coordinates;
        if (latitude === undefined || longitude === undefined) return;
        const at = { center: { lat: latitude, lng: longitude }, zoom: zoomOfSpan(longitudeDelta, width) };
        if (Date.now() < quietUntil.current || sameView(shown.current, at)) return;
        shown.current = at;
        onRegionChange(at.center, at.zoom);
      }}
    />
  );
}
