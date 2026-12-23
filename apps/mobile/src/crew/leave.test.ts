import { describe, expect, it } from "vitest";
import type { Translator } from "@/i18n";
import { leaveBody } from "./leave";

const i18n = { locale: "en-GB", t: (key: string, params?: Record<string, string>) => [key, ...Object.values(params ?? {})].join(" ") } as unknown as Translator;
const pool = (name: string, myBalance: number) => ({ id: name, name, currency: "EUR", partyId: null, myBalance, members: 3 });

describe("what the leave dialog says", () => {
  it("says nothing when others stay and I am square", () => {
    expect(leaveBody(3, [pool("Bar", 0)], i18n)).toBeUndefined();
  });
  it("says what I still owe and what I am still owed, pool by pool", () => {
    expect(leaveBody(3, [pool("Bar", -1200), pool("Pizza", -2), pool("Ski", 4000)], i18n)).toBe("crew.leaveOwes €12.00 Bar\ncrew.leaveOwed €40.00 Ski");
  });
  it("says the crew goes with its last member", () => {
    expect(leaveBody(1, [], i18n)).toBe("crew.leaveLastBody");
  });
});
