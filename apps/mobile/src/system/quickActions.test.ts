import { beforeEach, describe, expect, it, vi } from "vitest";

const crew = vi.hoisted(() => ({ parties: [] as object[], home: vi.fn(async () => undefined), refresh: vi.fn(async () => undefined) }));
const screen = vi.hoisted(() => ({ push: vi.fn(), toast: vi.fn() }));
const failed = vi.hoisted(() => vi.fn());
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-router", () => ({ router: { push: screen.push } }));
vi.mock("@/ui/Toast", () => ({ showToast: screen.toast }));
vi.mock("expo-quick-actions", () => ({}));
vi.mock("expo-quick-actions/router", () => ({ useQuickActionRouting: () => undefined }));
vi.mock("@/drinks/actions", () => ({}));
vi.mock("@/drinks/pourNow", () => ({}));
vi.mock("@/drinks/undoToast", () => ({}));
vi.mock("@/motion/haptics", () => ({ haptic: { confirmed: () => undefined } }));
vi.mock("@/state/store", () => ({}));
vi.mock("@/server/errors", () => ({ showFailure: () => failed }));
vi.mock("@/server/crewData", () => ({ useCrewData: { getState: () => ({ parties: crew.parties }) }, setPartyStatus: crew.home, refreshParties: crew.refresh }));

import type { Translator } from "@/i18n";
import { runQuickAction } from "./quickActions";

const HOUR = 3_600_000;
const party = (id: string, startedAgo: number, endsIn: number, more: object = {}) => ({ id, startsAt: Date.now() - startedAgo * HOUR, endsAt: Date.now() + endsIn * HOUR, closedAt: null, myResponse: "going", ...more });
const home = () => runQuickAction("home", { t: (key: string) => key } as unknown as Translator);

beforeEach(() => {
  crew.home.mockReset().mockResolvedValue(undefined);
  crew.refresh.mockReset().mockResolvedValue(undefined);
  screen.push.mockReset();
  screen.toast.mockReset();
  failed.mockReset();
});

describe("I'm home (HUB-02)", () => {
  it("answers for the party going on", () => {
    crew.parties = [party("ended", 5, -1), party("live", 6, 2), party("not mine", 1, 2, { myResponse: "invited" }), party("tomorrow", -20, 26)];
    home();
    expect(crew.home).toHaveBeenCalledExactlyOnceWith("live", { homeSafe: true });
  });

  it("answers for the last party once it is over", () => {
    crew.parties = [party("last week", 170, -164), party("before", 9, -5), party("closed", 5, 2, { closedAt: Date.now() - HOUR })];
    home();
    expect(crew.home).toHaveBeenCalledExactlyOnceWith("closed", { homeSafe: true });
  });

  it("leaves an older night alone, and opens the way home instead of saying nothing", async () => {
    crew.parties = [party("yesterday", 26, -20)];
    home();
    await vi.waitFor(() => expect(screen.push).toHaveBeenCalledWith("/home"));
    expect(crew.home).not.toHaveBeenCalled();
  });

  it("asks the server when the phone knows no party yet, and says it was told", async () => {
    crew.parties = [];
    crew.refresh.mockImplementation(async () => {
      crew.parties = [party("live", 1, 2)];
      return undefined;
    });
    home();
    await vi.waitFor(() => expect(screen.toast).toHaveBeenCalledOnce());
    expect(crew.home).toHaveBeenCalledExactlyOnceWith("live", { homeSafe: true });
  });

  it("says so when the crew could not be told", async () => {
    crew.parties = [party("live", 1, 2)];
    crew.home.mockRejectedValue(new Error("offline"));
    home();
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
  });
});
