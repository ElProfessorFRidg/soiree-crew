import { describe, expect, it, vi } from "vitest";
import type { Crew } from "@/server/crewData";

vi.mock("@/i18n", () => ({ useT: () => ({}) }));
vi.mock("@/server/crewData", () => ({ useCrewData: () => [] }));
vi.mock("@/server/session", () => ({ useSession: () => null }));

import { chatNames, conversationTitle } from "./names";

const crew = (id: string, ...members: [id: string, displayName: string, nickname?: string][]) =>
  ({ id, members: members.map(([m, displayName, nickname]) => ({ id: m, username: m, displayName, nickname: nickname ?? null, role: "member" })) }) as unknown as Crew;
const people = {
  crews: [crew("flat", ["me", "Lucas"], ["tom", "Tom", "Tomate"]), crew("school", ["l1", "Lucas"], ["me", "Lucas"], ["l3", "lucas"], ["tom", "Tom"])],
  conversations: [{ otherUserId: "friend", title: "Noor" }],
  me: { userId: "me", displayName: "Lucas" },
  someone: "Quelqu'un",
};

describe("chatNames (QOL-11)", () => {
  it("tells people with the same name apart, the way their crew does", () => {
    const name = chatNames(people);
    expect(["l1", "me", "l3"].map((id) => name(id, "school"))).toEqual(["Lucas", "Lucas 2", "lucas 3"]);
  });

  it("uses the nickname of the conversation's own crew", () => {
    const name = chatNames(people);
    expect([name("tom", "flat"), name("tom", "school")]).toEqual(["Tomate", "Tom"]);
  });

  it("falls back to any shared crew, then the direct chat, then nobody in particular", () => {
    const name = chatNames(people);
    expect([name("l3", "flat"), name("me"), name("friend"), name("gone", "flat")]).toEqual(["lucas 3", "Lucas", "Noor", "Quelqu'un"]);
  });

  it("tells two direct chats with a « Lucas » apart", () => {
    const name = chatNames({ ...people, crews: [people.crews[1]!] });
    const titles = ["l1", "l3"].map((otherUserId) => conversationTitle({ otherUserId, title: "Lucas" }, name));
    expect(titles).toEqual(["Lucas", "lucas 3"]);
    expect(conversationTitle({ otherUserId: null, title: "Les Quais" }, name)).toBe("Les Quais");
  });
});
