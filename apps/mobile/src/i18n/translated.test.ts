import { describe, expect, it } from "vitest";
import { de as gamesDe } from "@/games/i18n/de";
import { en as gamesEn } from "@/games/i18n/en";
import { es as gamesEs } from "@/games/i18n/es";
import { fr as gamesFr } from "@/games/i18n/fr";
import { it as gamesIt } from "@/games/i18n/it";
import { pt as gamesPt } from "@/games/i18n/pt";
import { ru as gamesRu } from "@/games/i18n/ru";
import { de } from "./de";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { it as italian } from "./it";
import { pt } from "./pt";
import { ru } from "./ru";

type Flat = Record<string, string>;
function flat(node: object, path = "", into: Flat = {}): Flat {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === "string") into[path + key] = value;
    else if (value && typeof value === "object") flat(value as object, `${path}${key}.`, into);
  }
  return into;
}

/** Two words of three letters or more, once the values are out: long enough not to be the same by chance. */
const isSentence = (text: string) => (text.replace(/\{\w+\}/g, "").match(/\p{L}{3,}/gu) ?? []).length >= 2;

/** Names and words that are the same everywhere: the app, brands, drinks, "happy hour". */
const SAME = new Set([
  "common.appName", "account.eraseCategory.checkIns", "bars.happyHour", "venue.hours.hasHappy", "venue.hours.happy", "place.happyField", "place.happyLine",
  "recap.storyFooter", "settings.version", "updates.otaProd", "updates.otaPreview", "updates.minimumOS", "place.tags.hiphop",
  "drinkCatalogue.brandSearchPlaceholder", "bar.searchPlaceholder", "bar.havePlaceholder", "myGlass.pourPlaceholder",
]);

const copied = (language: object, english: object) => {
  const reference = flat(english);
  return Object.entries(flat(language))
    .filter(([key, text]) => reference[key] === text && isSentence(text) && !SAME.has(key))
    .map(([key, text]) => `${key}: ${text}`);
};

describe("nothing is left in English", () => {
  it.each(Object.entries({ fr, es, it: italian, de, pt, ru }))("app, %s", (_, language) => {
    expect(copied(language, en)).toEqual([]);
  });
  it("the crew's cards name each game as the catalogue does", () => {
    for (const { crewCards, games } of [gamesFr, gamesEn, gamesEs, gamesIt, gamesDe, gamesPt, gamesRu]) {
      const { neverEver, pointBlank, verdict, bigDare, truth, dare } = crewCards.kind;
      expect([neverEver, pointBlank, verdict, bigDare]).toEqual([games.neverEver.name, games.pointBlank.name, games.verdict.name, games.bigDeck.name]);
      for (const half of [truth, dare]) expect(half.startsWith(`${games.truthDare.name}`)).toBe(true);
    }
  });
  it.each(Object.entries({ fr: gamesFr, es: gamesEs, it: gamesIt, de: gamesDe, pt: gamesPt, ru: gamesRu }))("games, %s", (_, language) => {
    expect(copied(language, gamesEn)).toEqual([]);
  });
});
