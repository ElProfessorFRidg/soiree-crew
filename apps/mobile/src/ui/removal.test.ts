import { expect, it, vi } from "vitest";

vi.mock("./confirm", () => ({ confirmAction: async () => true }));
import { excerpt } from "./removal";

it("quotes a short text whole and cuts a long one between two words", () => {
  expect(excerpt("  J'ai  pas soif ")).toBe("J'ai pas soif");
  expect(excerpt("un deux trois quatre", 12)).toBe("un deux...");
  expect(excerpt("anticonstitutionnellement", 10)).toBe("anticonsti...");
});
