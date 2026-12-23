import { describe, expect, it, vi } from "vitest";

vi.mock("expo-localization", () => ({ getLocales: () => [{ languageTag: "fr-FR", languageCode: "fr", regionCode: "FR" }] }));
vi.mock("./inbox", () => ({ isKind: () => true }));

import { createTranslator } from "@/i18n";
import type { InboxItem } from "./inbox";
import { itemText } from "./text";

const fr = createTranslator("fr");
const line = (params: InboxItem["params"]) =>
  itemText(fr, { id: "n", kind: "round", partyId: "p", crewId: null, actorId: "tom", refId: "r", params, count: 1, at: 0, readAt: null }).replace(/[\u00a0\u202f]/g, " ");

describe("the notification of a round (N-18)", () => {
  it("names who paid and my share, not who held the phone", () => {
    expect(line({ name: "Léa", payer: "Léa", share: 700, currency: "EUR" })).toBe("Tournée payée par Léa. Ta part : 7,00 €.");
    expect(line({ name: "Léa", payer: "Léa" })).toBe("Tournée payée par Léa.");
  });
  it("tells the payer their round was logged", () => {
    expect(line({ name: "Tom", payer: "Léa", payerIsYou: true })).toBe("Tom a noté ta tournée.");
  });
  it("only says who logged it when the server is older", () => {
    expect(line({ name: "Tom" })).toBe("Tom a noté une tournée pour toi.");
  });
});
