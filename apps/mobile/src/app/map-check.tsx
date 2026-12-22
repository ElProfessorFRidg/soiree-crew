import { Redirect } from "expo-router";
import { useState } from "react";
import { Platform, Settings, useWindowDimensions, View } from "react-native";
import { CrewMap } from "@/map/CrewMap";
import type { LatLng } from "@/motion/math/map";
import type { VenueSummary } from "@/server/venueData";

// CI only (.github/workflows/build.yml, "Screens on iOS"): Apple's map cannot be drawn anywhere but on
// Apple's system, and the Bars tab needs an account. Every kind of pin, on fixed places.

const venue = (id: string, lat: number, lng: number, more: Partial<VenueSummary> = {}): VenueSummary => ({
  id, name: id, kind: "bar", lat, lng, address: "", isHq: false, bossId: null, bossName: null, myPoints: 0, bossPoints: 0, explored: true, hereNow: 0, ...more,
});
const VENUES = [
  venue("Le Zinc", 45.7655, 4.8372, { bossId: "jade", bossName: "Jade" }),
  venue("Le Comptoir", 45.7612, 4.8341, { explored: false }),
  venue("Le Tapis", 45.7628, 4.8392, { kind: "club", hereNow: 3 }),
  venue("La Cave", 45.7668, 4.8335, { happyNow: true }),
  venue("QG", 45.7595, 4.8376, { kind: "home", isHq: true }),
];
const FRIENDS = [{ userId: "lou", name: "Lou", lat: 45.7641, lng: 4.8318, accuracy: 10, at: 0 }];

export default function MapCheck() {
  const { height } = useWindowDimensions();
  const [view, setView] = useState<{ center: LatLng; zoom: number }>({ center: { lat: 45.7634, lng: 4.8357 }, zoom: 15 });
  const [selectedId, setSelectedId] = useState<string | null>("La Cave");
  if (Platform.OS !== "ios" || Settings.get("ciRoute") !== "/map-check") return <Redirect href="/" />;
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 16 }}>
      <CrewMap
        {...view}
        height={Math.round(height * 0.6)}
        onRegionChange={(center, zoom) => setView({ center, zoom })}
        accessibilityLabel="map-check"
        venues={VENUES}
        friends={FRIENDS}
        mine={null}
        selectedId={selectedId}
        onSelect={(next) => setSelectedId(next?.id ?? null)}
        onFriend={() => undefined}
        takeovers={{}}
        still
      />
    </View>
  );
}
