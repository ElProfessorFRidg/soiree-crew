import type { FriendLocation } from "@/location/liveShare";
import type { LatLng } from "@/motion/math/map";
import type { VenueSummary } from "@/server/venueData";

/** The crew's map. iPhone and iPad draw it with Apple's map, everything else with tiles (docs/adr/0003-maps.md). */
export interface CrewMapProps {
  center: LatLng;
  /** Tile zoom, whichever map draws it. */
  zoom: number;
  height: number;
  /** The person moved the map: never called for a move the screen asked for. */
  onRegionChange: (center: LatLng, zoom: number) => void;
  accessibilityLabel: string;
  venues: VenueSummary[];
  friends: FriendLocation[];
  mine: LatLng | null;
  selectedId: string | null;
  onSelect: (venue: VenueSummary | null) => void;
  onFriend: (userId: string) => void;
  /** When each venue changed boss, by venue, for the takeover moment. */
  takeovers: Record<string, number>;
  still: boolean;
}
