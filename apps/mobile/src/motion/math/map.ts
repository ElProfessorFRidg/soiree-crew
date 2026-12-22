export const MAP_TILE_SIZE = 256;
export const MIN_MAP_ZOOM = 3;
export const MAX_MAP_ZOOM = 18;
/** The closest the map opens by itself: one bar still shows the streets around it. */
const MAX_FIT_ZOOM = 16;

export interface LatLng {
  lat: number;
  lng: number;
}

export function project({ lat, lng }: LatLng, zoom: number): { x: number; y: number } {
  const scale = MAP_TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale };
}

export function unproject(x: number, y: number, zoom: number): LatLng {
  const scale = MAP_TILE_SIZE * 2 ** zoom;
  // The map wraps horizontally, but latitude stops at the Web Mercator poles. Keeping the
  // committed centre inside those bounds prevents a long pan from producing invalid regions.
  const wrappedX = ((x % scale) + scale) % scale;
  const clampedY = Math.max(0, Math.min(scale, y));
  const lng = (wrappedX / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * clampedY) / scale;
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lng };
}

/** Centre and zoom that fit a set of points, for the first view of the map. */
export function fitRegion(points: LatLng[], width: number, height: number): { center: LatLng; zoom: number } {
  // Nothing to show and no position: the whole country, never one town that looks like a guess.
  if (!points.length) return { center: { lat: 46.6, lng: 2.4 }, zoom: 5 };
  const lats = points.map((p) => p.lat);
  // Find the shortest longitude arc containing every point. A plain min/max would zoom out to
  // the whole planet for two nearby venues on opposite sides of the antimeridian.
  const sortedLngs = points.map((p) => ((p.lng % 360) + 360) % 360).sort((a, b) => a - b);
  let largestGap = -1;
  let arcStart = sortedLngs[0]!;
  for (let index = 0; index < sortedLngs.length; index++) {
    const here = sortedLngs[index]!;
    const next = index === sortedLngs.length - 1 ? sortedLngs[0]! + 360 : sortedLngs[index + 1]!;
    if (next - here > largestGap) {
      largestGap = next - here;
      arcStart = next % 360;
    }
  }
  const arcWidth = 360 - largestGap;
  const centerLng = ((arcStart + arcWidth / 2 + 540) % 360) - 180;
  const center = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: centerLng };
  const relativeLng = (lng: number) => centerLng + ((((lng - centerLng) % 360) + 540) % 360) - 180;
  const unwrapped = points.map((point) => relativeLng(point.lng));
  for (let zoom = MAX_FIT_ZOOM; zoom > MIN_MAP_ZOOM; zoom--) {
    const a = project({ lat: Math.max(...lats), lng: Math.min(...unwrapped) }, zoom);
    const b = project({ lat: Math.min(...lats), lng: Math.max(...unwrapped) }, zoom);
    if (b.x - a.x < width * 0.8 && b.y - a.y < height * 0.7) return { center, zoom };
  }
  return { center, zoom: MIN_MAP_ZOOM };
}

/** Around me: my streets, or a little wider when that brings the first venue into view. */
export function regionAround(here: LatLng, venues: LatLng[], width: number, height: number): { center: LatLng; zoom: number } {
  for (const zoom of [15, 14, 13]) {
    const middle = project(here, zoom);
    const seen = venues.some((venue) => {
      const point = project(venue, zoom);
      return Math.abs(point.x - middle.x) < width * 0.42 && Math.abs(point.y - middle.y) < height * 0.42;
    });
    if (seen) return { center: here, zoom };
  }
  return { center: here, zoom: 15 };
}

// Apple's map counts zoom from the width of the world on screen, and is given a square of degrees to show:
// away from the equator that square is taller than it is wide, and the map backs off to fit it.

/** The zoom to give Apple's map so that it shows what a tile map shows at `zoom`. */
export function appleZoom({ lat }: LatLng, zoom: number, width: number, height: number): number {
  const degreesPerPixel = 360 / (MAP_TILE_SIZE * 2 ** zoom);
  return Math.log2(360 / (degreesPerPixel * Math.min(width, height * Math.cos((lat * Math.PI) / 180))));
}

/** The tile zoom of a view `width` wide that spans `longitudeDelta` degrees. */
export function zoomOfSpan(longitudeDelta: number, width: number): number {
  return Math.log2((360 * width) / (MAP_TILE_SIZE * Math.max(longitudeDelta, 1e-9)));
}

/** Whether two views are the same to the eye: under 12 pixels and a tenth of a zoom level apart. */
export function sameView(a: { center: LatLng; zoom: number }, b: { center: LatLng; zoom: number }): boolean {
  const from = project(a.center, a.zoom);
  const to = project(b.center, a.zoom);
  return Math.abs(a.zoom - b.zoom) < 0.1 && Math.hypot(from.x - to.x, from.y - to.y) < 12;
}

export interface MapTile {
  key: string;
  zoom: number;
  column: number;
  row: number;
  x: number;
  y: number;
  size: number;
}

/**
 * The tiles covering a map. `detail` 1 takes them one zoom deeper at half the size, so they stay sharp on a
 * dense screen. `ring` adds tiles around the edge, so a pan shows no blank before it settles.
 */
export function mapTiles(center: LatLng, zoom: number, width: number, height: number, { detail = 0, ring = 0 }: { detail?: 0 | 1; ring?: number } = {}): MapTile[] {
  if (!width || !height) return [];
  const tileZoom = zoom + detail;
  const size = MAP_TILE_SIZE / 2 ** detail;
  const origin = project(center, zoom);
  const left = origin.x - width / 2;
  const top = origin.y - height / 2;
  const world = 2 ** tileZoom;
  const tiles: MapTile[] = [];
  for (let x = Math.floor(left / size) - ring; x <= Math.floor((left + width) / size) + ring; x++) {
    for (let row = Math.floor(top / size) - ring; row <= Math.floor((top + height) / size) + ring; row++) {
      if (row < 0 || row >= world) continue;
      tiles.push({ key: `${tileZoom}/${x}/${row}`, zoom: tileZoom, column: ((x % world) + world) % world, row, x: x * size - left, y: row * size - top, size });
    }
  }
  return tiles;
}
