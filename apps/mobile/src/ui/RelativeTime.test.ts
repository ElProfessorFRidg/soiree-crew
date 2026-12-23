import { expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Text: "Text", Pressable: "Pressable", StyleSheet: { create: (s: object) => s } }));
vi.mock("@/i18n", () => ({ useT: () => null }));
vi.mock("@/state/store", () => ({ useAppStore: () => null }));
vi.mock("@/motion/haptics", () => ({ haptic: {} }));
vi.mock("./Text", () => ({ Text: "Text" }));
import type { Translator } from "@/i18n";
import { relativeLabel } from "./RelativeTime";

const i18n = { locale: "en-GB", language: "en", t: (key: string) => key, plural: (key: string, count: number) => `${key}:${count}` } as unknown as Translator;
const at = (day: number, hour: number, minute = 0) => new Date(2026, 5, day, hour, minute).getTime();

it("counts the days of the calendar, not slices of 24 hours", () => {
  expect(relativeLabel(at(14, 20), at(15, 21), i18n)).toBe("yesterday");
  // Sunday evening, read on Tuesday at 2 am.
  expect(relativeLabel(at(14, 20), at(16, 2), i18n)).toBe("2 days ago");
  expect(relativeLabel(at(15, 23), at(16, 2), i18n)).toBe("3 hr ago");
  expect(relativeLabel(at(9, 20), at(15, 21), i18n)).toBe("6 days ago");
  expect(relativeLabel(at(8, 20), at(15, 21), i18n)).toBeNull();
});
