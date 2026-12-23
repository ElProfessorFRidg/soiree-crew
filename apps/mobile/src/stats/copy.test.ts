import { describe, expect, it, vi } from "vitest";

vi.mock("expo-localization", () => ({ getLocales: () => [] }));

import { createTranslator } from "@/i18n";
import { ru } from "@/i18n/ru";

const LANGUAGES = ["fr", "en", "es", "it", "de", "pt", "ru"] as const;

describe("the words around the crew's figures", () => {
  it.each(LANGUAGES)("counts one point and one night in %s", (language) => {
    const i18n = createTranslator(language);
    for (const key of ["venue.rivalryLead", "venue.rivalryBehind", "crewStats.nextMilestone", "wrapped.topVenue", "wrapped.topVenueHq"] as const) {
      const [one, five] = [1, 5].map((n) => i18n.plural(key, n));
      expect(one).toContain("1");
      expect(five).toContain("5");
      expect(one!.replace("1", ""), key).not.toBe(five!.replace("5", ""));
    }
  });

  it("declines Russian for 2 as well", () => {
    for (const forms of [ru.venue.rivalryLead, ru.venue.rivalryBehind, ru.crewStats.nextMilestone, ru.wrapped.topVenue, ru.wrapped.topVenueHq]) {
      expect(Object.keys(forms).sort()).toEqual(["few", "many", "one", "other"]);
    }
  });

  it("speaks of evenings at the bar the crew goes to most, and calls the HQ only the HQ", () => {
    const fr = createTranslator("fr");
    expect(fr.plural("wrapped.topVenue", 4)).toMatch(/4 soirées$/);
    expect(fr.plural("wrapped.topVenue", 4)).not.toMatch(/QG|passage/);
    expect(fr.plural("wrapped.topVenueHq", 4)).toBe("le QG, 4 soirées");
  });
});
