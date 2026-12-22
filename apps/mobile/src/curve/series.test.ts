import { describe, expect, it } from "vitest";
import { nightKey } from "@crew/units";
import { buildSeries } from "./series";

const HOUR = 3_600_000;
const nightStart = Date.UTC(2026, 5, 20, 6);
const at = (hour: number) => nightStart + (hour - 6) * HOUR;
const drink = (id: string, consumedAt: number) => ({ id, volumeMl: 500, abv: 0.06, consumedAt, withFood: false });
const day = (intakes: ReturnType<typeof drink>[], now: number) =>
  buildSeries("day", { intakes, profile: { weightKg: 70, bodyModel: "male" }, now, nightStart, eveningOf: (at) => nightKey(at, 0, 6) });

describe("the curve of the day", () => {
  const tonight = [drink("a", at(20)), drink("b", at(20.5)), drink("c", at(21))];

  it("starts at tonight's first drink and finds the real peak, whatever was drunk on earlier nights", () => {
    const alone = day(tonight, at(26));
    const withHistory = day([drink("old", at(20) - 72 * HOUR), ...tonight], at(26));
    expect(withHistory.points[0]!.at).toBe(at(20));
    expect(withHistory.peak!.at).toBeLessThan(at(23));
    expect(withHistory.peak!.value).toBeCloseTo(alone.peak!.value, 3);
  });

  it("shows the last three hours when nothing was drunk tonight", () => {
    const series = day([drink("old", at(20) - 72 * HOUR)], at(20));
    expect(series.points[0]!.at).toBe(at(17));
    expect(series.peak).toBeNull();
  });
});
