import { describe, expect, it } from "vitest";
import { appleZoom, fitRegion, mapTiles, regionAround, sameView, unproject, zoomOfSpan } from "./map";

describe("map regions", () => {
  it("keeps nearby venues across the antimeridian in one local view", () => {
    const result = fitRegion(
      [
        { lat: -17.7134, lng: 179.8 },
        { lat: -17.714, lng: -179.8 },
      ],
      390,
      360,
    );

    expect(Math.abs(result.center.lng)).toBeGreaterThan(179);
    expect(result.zoom).toBeGreaterThan(8);
  });

  it("keeps the streets around a lone venue in view, though fingers can zoom closer", () => {
    expect(fitRegion([{ lat: 45.764, lng: 4.8357 }], 350, 390).zoom).toBe(16);
  });

  it("wraps longitude and clamps latitude after a long pan", () => {
    const west = unproject(-1_000_000, -1_000_000, 12);
    const east = unproject(1_000_000, 1_000_000, 12);

    expect(west.lng).toBeGreaterThanOrEqual(-180);
    expect(west.lng).toBeLessThan(180);
    expect(east.lng).toBeGreaterThanOrEqual(-180);
    expect(east.lng).toBeLessThan(180);
    expect(Math.abs(west.lat)).toBeLessThan(86);
    expect(Math.abs(east.lat)).toBeLessThan(86);
  });

  it("opens on my streets, and widens only for a venue that is just outside", () => {
    const here = { lat: 45.76, lng: 4.84 };
    const around = (venues: { lat: number; lng: number }[]) => regionAround(here, venues, 350, 390);

    expect(around([])).toEqual({ center: here, zoom: 15 });
    expect(around([{ lat: 45.761, lng: 4.841 }]).zoom).toBe(15);
    expect(around([{ lat: 45.76, lng: 4.849 }]).zoom).toBe(14);
    // A crew whose bars are all in another town: still my streets.
    expect(around([{ lat: 48.85, lng: 2.35 }])).toEqual({ center: here, zoom: 15 });
  });

  it("does not pick a town when nothing is known", () => {
    expect(fitRegion([], 350, 390).zoom).toBeLessThan(7);
  });

  it("covers the whole map with tiles, plain or sharp, without a hole", () => {
    for (const detail of [0, 1] as const) {
      const tiles = mapTiles({ lat: 45.76, lng: 4.84 }, 15, 350, 390, { detail });
      const size = detail ? 128 : 256;
      expect(tiles.every((tile) => tile.zoom === 15 + detail && tile.size === size)).toBe(true);
      expect(Math.min(...tiles.map((tile) => tile.x))).toBeLessThanOrEqual(0);
      expect(Math.min(...tiles.map((tile) => tile.y))).toBeLessThanOrEqual(0);
      expect(Math.max(...tiles.map((tile) => tile.x + size))).toBeGreaterThanOrEqual(350);
      expect(Math.max(...tiles.map((tile) => tile.y + size))).toBeGreaterThanOrEqual(390);
      expect(new Set(tiles.map((tile) => tile.key)).size).toBe(tiles.length);
    }
    expect(mapTiles({ lat: 45.76, lng: 4.84 }, 15, 0, 390)).toEqual([]);
  });
});

describe("Apple's map", () => {
  // MapKit shows the whole square of degrees it is given, whatever the shape of the view.
  const spanShown = (lat: number, zoom: number, width: number, height: number) => {
    const degrees = 360 / 2 ** zoom;
    return Math.max(degrees, (degrees * width) / (height * Math.cos((lat * Math.PI) / 180)));
  };

  it("opens as wide as the tile map would, in a wide view and in a tall one", () => {
    for (const [width, height] of [[358, 390], [358, 720], [700, 420]] as const) {
      for (const lat of [0, 45.76, 60]) {
        const span = spanShown(lat, appleZoom({ lat, lng: 4 }, 15, width, height), width, height);
        expect(zoomOfSpan(span, width)).toBeCloseTo(15, 5);
      }
    }
  });

  it("tells a move of the map from the same view again", () => {
    const here = { center: { lat: 45.764, lng: 4.8357 }, zoom: 15 };
    expect(sameView(here, { ...here, zoom: 15.02 })).toBe(true);
    expect(sameView(here, { center: { lat: 45.7643, lng: 4.8357 }, zoom: 15 })).toBe(true);
    expect(sameView(here, { center: { lat: 45.766, lng: 4.8357 }, zoom: 15 })).toBe(false);
    expect(sameView(here, { ...here, zoom: 14 })).toBe(false);
  });
});
