import { describe, expect, it } from "vitest";
import { joinNames } from "./join";
import type { UiLanguage } from "./preferences";

const TAGS: Record<UiLanguage, string> = { fr: "fr-FR", en: "en-GB", es: "es-ES", it: "it-IT", de: "de-DE", pt: "pt-PT", ru: "ru-RU" };
const LISTS = [[], ["Jade"], ["Jade", "Malik"], ["Jade", "Malik", "Lou"], ["Lou", "Inés"], ["Lou", "Hilario"], ["Lou", "Hielo"]];

describe("a list of names, without Intl.ListFormat (absent from Hermes on iOS)", () => {
  it.each(Object.entries(TAGS))("reads like the platform's own list in %s", (language, tag) => {
    const platform = new Intl.ListFormat(tag, { type: "conjunction" });
    for (const names of LISTS) expect(joinNames(names, language as UiLanguage)).toBe(platform.format(names));
  });
});
