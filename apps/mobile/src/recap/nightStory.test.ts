import { describe, expect, it } from "vitest";
import type { Recap } from "@/server/recapData";
import { narrate, nightFacts, TONES, type NightFacts } from "./nightStory";

const at = (hour: number, minute = 0) => new Date(2026, 11, 19, hour, minute).getTime();
const clock = (time: number) => `${new Date(time).getHours()}:${String(new Date(time).getMinutes()).padStart(2, "0")}`;
const recap = (people: string[], timeline: { at: number; kind: string; userId?: string; count?: number }[]): Recap =>
  ({
    party: { id: "p", crewId: "c", name: "Samedi", mood: "party", startsAt: at(21), endsAt: at(27), closedAt: at(27) },
    participants: people.map((userId) => ({ userId, name: userId })),
    timeline,
    quotes: [],
  }) as unknown as Recap;
const facts = (people: string[], timeline: Parameters<typeof recap>[1]) => nightFacts(recap(people, timeline), (id) => id ?? "", "samedi 19 décembre", clock);
const home = (userId: string, time: number) => ({ at: time, kind: "homeSafe", userId });

describe("the facts of the night (AI-02)", () => {
  it("counts rounds, not the people they were for", () => {
    expect(facts(["jade", "malik"], [{ at: at(22), kind: "round", userId: "jade", count: 8 }]).rounds).toBe(1);
  });

  it("names the last one home only when enough people said so", () => {
    const four = ["jade", "malik", "ines", "tom"];
    expect(facts(four, [home("jade", at(22, 30))]).lastHome).toBeNull();
    expect(facts(four, [home("jade", at(26)), home("malik", at(28))]).lastHome).toEqual({ name: "malik", time: "4:00" });
    expect(facts([...four, "sam"], [home("jade", at(26)), home("malik", at(28))]).lastHome).toBeNull();
    expect(facts(["jade"], [home("jade", at(26))]).lastHome).toBeNull();
  });

  it("does not take an answer given at noon for the time someone got home", () => {
    expect(facts(["jade", "malik", "ines"], [home("jade", at(26)), home("malik", at(27)), home("ines", at(36, 4))]).lastHome).toEqual({ name: "malik", time: "3:00" });
  });
});

describe("the story", () => {
  const one: NightFacts = { party: "Samedi", date: "19 décembre", people: ["Jade"], venues: [], firstIn: "Jade", takeovers: [], rounds: 1, lastHome: null, quote: null };
  const told = (f: NightFacts, language: "fr" | "en") => TONES.flatMap((tone) => Array.from({ length: 12 }, (_, variant) => narrate(f, tone, language, variant)));

  it("never counts one as many", () => {
    for (const story of told(one, "fr")) expect(story).not.toMatch(/\b1\b|répondent|personnes|âmes|tournées offertes|toujours les mêmes/);
    for (const story of told(one, "en")) expect(story).not.toMatch(/\b1\b|\banswer the|people who|souls|\brounds\b|suspects/);
  });

  it("does not say who came first when nobody else came", () => {
    for (const story of [...told(one, "fr"), ...told(one, "en")]) expect(story).not.toMatch(/avant tout le monde|en premier|before (anyone|everyone)|first/i);
  });

  it("still counts several", () => {
    const many = { ...one, people: ["Jade", "Malik", "Ines"], rounds: 3 };
    expect(told(many, "fr").every((story) => story.includes("3"))).toBe(true);
    expect(told(many, "en").every((story) => story.includes("3"))).toBe(true);
  });
});
