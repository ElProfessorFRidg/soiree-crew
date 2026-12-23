import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ calls: [] as { call: string; body: unknown }[], down: false }));
vi.mock("./api", () => ({
  api: async (path: string, options: { method?: string; body?: unknown } = {}) => {
    http.calls.push({ call: `${options.method ?? "GET"} ${path}`, body: options.body });
    if (http.down || !options.method) throw new Error("offline");
    return { id: "server-made" };
  },
}));
vi.mock("./session", () => ({ sessionStillCurrent: () => true, useSession: { getState: () => ({ session: { userId: "me" } }) } }));

import { callCrew, clearNightStatus, setNightStatus, useRadar, type Radar } from "./radarData";

const call = (id: string, userId: string, partyId: string | null = null) => ({ id, userId, note: "", partyId, at: 1, replies: [] });
const board = (...calls: Radar["calls"]): Radar => ({ tonight: "2026-12-22", nights: ["2026-12-22", "2026-12-23"], members: [], statuses: [], calls });
const shown = () => Object.values(useRadar.getState().byCrew).map((r) => r.calls.map((c) => c.id));

beforeEach(() => {
  http.calls = [];
  http.down = false;
  useRadar.setState({ byCrew: { a: board(call("mine", "me"), call("tom", "tom"), call("party", "me", "p")), b: board(call("mine-too", "me")) } });
});

describe("my call to the crew (N-03)", () => {
  it("leaves every board as soon as I stay in or take my status back", async () => {
    await setNightStatus("a", "2026-12-22", "home", "me");
    expect(shown()).toEqual([["tom", "party"], []]);
    useRadar.setState({ byCrew: { a: board(call("mine", "me")) } });
    await clearNightStatus("a", "2026-12-22", "me");
    expect(shown()).toEqual([[]]);
  });

  it("stays when I still go out, or when the change is for another night", async () => {
    await setNightStatus("a", "2026-12-22", "maybe", "me");
    await setNightStatus("a", "2026-12-23", "home", "me");
    await clearNightStatus("a", "2026-12-23", "me");
    expect(shown()).toEqual([["mine", "tom", "party"], ["mine-too"]]);
  });

  it("comes back when the server did not take it", async () => {
    http.down = true;
    await expect(setNightStatus("a", "2026-12-22", "unavailable", "me")).rejects.toThrow("offline");
    expect(shown()).toEqual([["mine", "tom", "party"], ["mine-too"]]);
  });

  it("carries the id the form gave it", async () => {
    await callCrew("a", { id: "form", note: "Le Zinc" });
    expect(http.calls[0]).toEqual({ call: "POST /v1/crews/a/out-calls", body: { id: "form", note: "Le Zinc" } });
  });
});
