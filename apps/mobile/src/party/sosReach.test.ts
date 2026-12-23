import { describe, expect, it } from "vitest";
import type { Crew, LiveParty, Party } from "@/server/crewData";
import type { Translator } from "@/i18n";
import { fr } from "@/i18n/fr";
import { peopleText, sosReach } from "./sosReach";

const crew = (id: string, ...names: string[]) => ({ id, members: names.map((n) => ({ id: n, displayName: n })) }) as unknown as Crew;
const night = (crewId: string, ...going: string[]) => ({
  party: { id: "p", crewId } as Party,
  live: { members: [...going.map((n) => ({ userId: n, displayName: n, response: "going" })), { userId: "absent", displayName: "absent", response: "invited" }] } as unknown as LiveParty,
});

describe("who the SOS button names", () => {
  it("is nobody without an account, without a crew, or alone in one", () => {
    expect(sosReach(undefined, [crew("a", "Tom")], null)).toEqual([]);
    expect(sosReach("me", [], null)).toEqual([]);
    expect(sosReach("me", [crew("a", "me")], null)).toEqual([]);
  });

  it("is every crew without a party, each person once", () => {
    expect(sosReach("me", [crew("a", "me", "Tom"), crew("b", "me", "Tom", "Jade")], null)).toEqual(["Tom", "Jade"]);
  });

  it("is the party's crew and its guests during a party", () => {
    expect(sosReach("me", [crew("a", "me", "Tom"), crew("b", "me", "Jade")], night("a", "me", "Lea"))).toEqual(["Lea", "Tom"]);
  });

  it("is only the people there when I am a guest", () => {
    expect(sosReach("me", [crew("mine", "me", "Jade")], night("theirs", "me", "Lea"))).toEqual(["Lea"]);
  });

  it("falls back on my crews when nobody is at the party", () => {
    expect(sosReach("me", [crew("a", "me"), crew("b", "me", "Jade")], night("a", "me"))).toEqual(["Jade"]);
  });
});

describe("the names on the SOS screen", () => {
  it("reads as a sentence, and stays short", () => {
    const fill = (text: string, params: object) => Object.entries(params).reduce((all, [key, value]) => all.replace(`{${key}}`, String(value)), text);
    const i18n = {
      t: (_key: string, params: object) => fill(fr.sosAlert.and, params),
      plural: (_key: string, count: number, params: object) => fill(fr.sosAlert.andOthers.other, { count, ...params }),
    } as unknown as Translator;
    expect(["Jade", "Jade Tom", "Jade Tom Inès", "Jade Tom Inès Malik"].map((names) => peopleText(names.split(" "), i18n))).toEqual(["Jade", "Jade et Tom", "Jade, Tom et Inès", "Jade, Tom et 2 autres"]);
  });
});
