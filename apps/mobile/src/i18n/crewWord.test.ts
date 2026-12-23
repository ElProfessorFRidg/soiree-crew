import { describe, expect, it } from "vitest";
import { de as deGames } from "@/games/i18n/de";
import { es as esGames } from "@/games/i18n/es";
import { it as itGames } from "@/games/i18n/it";
import { pt as ptGames } from "@/games/i18n/pt";
import { de } from "./de";
import { es } from "./es";
import { it as italian } from "./it";
import { pt } from "./pt";

const CATALOGUES: Record<string, object[]> = { it: [italian, itGames], es: [es, esGames], pt: [pt, ptGames], de: [de, deGames] };
const texts = (value: unknown): string[] => (typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(texts) : []);

/** "Crew" is one word with one gender in each language: feminine in Italian, Spanish, Portuguese and German. */
const MASCULINE: Record<string, RegExp> = {
  it: /(?<!\p{L})(il|del|al|nel|dal|sul|un|tuo|suo|mio|questo|tuoi|miei|dei) (tuo |suo |mio |tuoi |miei |altro )?crew\b/iu,
  es: /(?<!\p{L})(el|del|al|un|este|otro|los|otros) (nuevo |otro )?crews?\b/iu,
  pt: /(?<!\p{L})(o|do|no|ao|um|num|pelo|teu|seu|meu|este|os|dos|nos|teus|meus) (teu |seu |meu |teus |meus |outro )?crews?\b/iu,
  de: /(?<!\p{L})(das|dem|vom|im|zum|beim|dein|mein|deinem|meinem) crew\b/iu,
};

describe("the word crew keeps its gender", () => {
  it.each(Object.entries(MASCULINE))("%s", (locale, wrong) => {
    expect(texts(CATALOGUES[locale]).filter((text) => wrong.test(text))).toEqual([]);
  });
});
