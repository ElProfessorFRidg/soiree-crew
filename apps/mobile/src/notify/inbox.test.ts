import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ items: [] as unknown[], read: [] as string[][] }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-notifications", () => ({ setBadgeCountAsync: async () => undefined }));
vi.mock("expo-localization", () => ({ getLocales: () => [] }));
vi.mock("@/server/session", () => ({ useSession: { getState: () => ({ session: { userId: "me" } }) }, sessionStillCurrent: () => true }));
vi.mock("@/server/api", () => ({
  api: async (path: string, options: { body?: { ids?: string[] } } = {}) => {
    if (path !== "/v1/notifications/read") return { items: server.items, unread: server.items.length };
    server.read.push(options.body?.ids ?? []);
    return { unread: 0 };
  },
}));

import { EMPTY_META, useChat } from "@/chat/store";
import { createTranslator } from "@/i18n";
import type { UiLanguage } from "@crew/units";
import { seenOnceShown } from "./channels";
import { itemRoute, NOTIFICATION_KINDS, refreshInbox, type InboxItem } from "./inbox";
import { itemText } from "./text";

const item = (kind: string, more: Partial<InboxItem> = {}): InboxItem => ({ id: kind, kind, partyId: null, crewId: null, actorId: null, refId: null, params: {}, count: 1, at: 1, readAt: null, ...more });

beforeEach(() => {
  server.items = [];
  server.read = [];
  useChat.setState({ meta: EMPTY_META });
});

describe("itemRoute", () => {
  it("opens the crew the item is about", () => {
    expect(itemRoute(item("outCall", { crewId: "c1" }))).toBe("/(tabs)/crew?crewId=c1");
    expect(itemRoute(item("gathering", { crewId: "c1" }))).toBe("/(tabs)/crew?crewId=c1");
    expect(itemRoute(item("confirmDrink", { crewId: "c1", partyId: "p1" }))).toBe("/leaderboard?crewId=c1");
    expect(itemRoute({ kind: "outCall", partyId: null, refId: null })).toBe("/(tabs)/crew");
    expect(itemRoute({ kind: "confirmDrink", partyId: null, refId: null })).toBe("/leaderboard");
  });

  it("opens the round itself", () => {
    expect(itemRoute(item("round", { partyId: "p1", refId: "r1" }))).toBe("/round?partyId=p1&roundId=r1");
    expect(itemRoute(item("round", { partyId: "p1" }))).toBe("/round?partyId=p1");
  });
});

describe("seenOnceShown (QOL-03)", () => {
  it("clears what was on screen, except what is about someone's safety", () => {
    const kept = ["sos", "quietMember", "unwell", "danger", "homeCheck", "notHome", "newDevice"];
    const items = [...NOTIFICATION_KINDS.map((kind) => item(kind)), item("round", { id: "already", readAt: 5 })];
    expect(seenOnceShown(items)).toEqual(NOTIFICATION_KINDS.filter((kind) => !kept.includes(kind)));
  });
});

describe("refreshInbox", () => {
  it("reads the rows an older server still sends for a muted conversation", async () => {
    useChat.setState({ meta: { ...EMPTY_META, quiet: ["muted"] } });
    server.items = [item("chatMessage", { id: "n1", refId: "muted" }), item("chatMessage", { id: "n2", refId: "loud" })];
    const items = await refreshInbox();
    expect(server.read).toEqual([["n1"]]);
    expect(items.map((i) => [i.id, i.readAt !== null])).toEqual([["n1", true], ["n2", false]]);
  });
});

describe("itemText", () => {
  it("says how many drinks wait, in every language", () => {
    const lines = (language: UiLanguage) => [1, 3, 5].map((count) => itemText(createTranslator(language), item("confirmDrink", { count, params: { name: "Tom" } })));
    expect(lines("fr")).toEqual(["Un verre à confirmer", "3 verres à confirmer", "5 verres à confirmer"]);
    expect(lines("en")).toEqual(["A drink to confirm", "3 drinks to confirm", "5 drinks to confirm"]);
    expect(lines("ru")).toEqual(["1 бокал ждёт подтверждения", "3 бокала ждут подтверждения", "5 бокалов ждут подтверждения"]);
    for (const language of ["es", "it", "de", "pt"] as const) {
      const [one, three] = lines(language);
      expect(three).toMatch(/^3 /);
      expect(one).not.toMatch(/\{|Tom/);
    }
  });
});
