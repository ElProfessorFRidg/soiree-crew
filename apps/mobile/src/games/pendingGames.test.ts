import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
vi.mock("@/system/extra", () => ({ extraNumber: () => 0 }));
vi.mock("@/server/session", () => ({ useSession: { getState: () => ({ session: { userId: "u", url: "https://games.example", token: "fixture-token", username: "jade", displayName: "Jade" } }) } }));
vi.mock("zustand/middleware", async (original) => ({ ...(await original<object>()), persist: (init: unknown) => init }));
import { flushGameResults, reportGameResult, reportGameWin, usePendingGames, type GameResultPayload } from "../server/gameData";

const result = (id: string): GameResultPayload => ({ id, crewId: "c", partyId: null, gameId: "fuse", playedAt: 1, members: [{ userId: "u", penalties: 0 }], guests: [2], record: null });
const win = (id: string) => ({ id, gameId: "fuse", winnerId: "u", accountIds: ["u", "v"], players: 3 });
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const settle = () => vi.waitFor(() => expect(usePendingGames.getState()).toEqual({ queue: [], wins: [] }));

beforeEach(() => {
  vi.unstubAllGlobals();
  usePendingGames.setState({ queue: [], wins: [] });
});

describe("finished games waiting for the network", () => {
  it("keeps a win made offline and sends it when the network is back", async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetcher);
    reportGameWin(win("w1"));
    await vi.waitFor(() => expect(usePendingGames.getState().wins).toMatchObject([{ id: "w1" }]));
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));

    fetcher.mockImplementation(async () => ok({ ok: true }));
    await vi.waitFor(async () => {
      await flushGameResults();
      expect(usePendingGames.getState().wins).toEqual([]);
    });
    expect(JSON.parse(fetcher.mock.calls.at(-1)?.[1].body)).toEqual(win("w1"));
  });

  it("never gives up on a win because the network stayed away, only because the server keeps failing", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetcher);
    usePendingGames.setState({ queue: [], wins: [{ ...win("w1"), attempts: 0 }] });
    for (let i = 0; i < 20; i++) await flushGameResults();
    expect(usePendingGames.getState().wins).toMatchObject([{ id: "w1", attempts: 0 }]);

    fetcher.mockImplementation(async () => new Response("{}", { status: 500 }));
    for (let i = 0; i < 7; i++) await flushGameResults();
    expect(usePendingGames.getState().wins).toMatchObject([{ id: "w1", attempts: 7 }]);
    await flushGameResults();
    expect(usePendingGames.getState().wins).toEqual([]);
  });

  it("gives each game its own answer, even when an older one leaves in the same go", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
      const { id } = JSON.parse(init.body) as { id: string };
      return ok({ id, winnerId: null, venueId: null, takeover: id === "old" ? { bossId: "someone", takenFrom: null } : null });
    }));
    usePendingGames.setState({ queue: [{ ...result("old"), attempts: 1 }], wins: [] });
    const first = vi.fn();
    const second = vi.fn();
    reportGameResult(result("a"), first);
    reportGameResult(result("b"), second);
    await settle();
    expect(first.mock.calls.map(([answer]) => answer.id)).toEqual(["a"]);
    expect(second.mock.calls.map(([answer]) => answer.id)).toEqual(["b"]);
  });

  it("drops what the server refuses and goes on with the next one", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => (init.body.includes('"bad"') ? new Response('{"error":"invalid"}', { status: 400 }) : ok({ ok: true }))));
    usePendingGames.setState({ queue: [], wins: [{ ...win("bad"), attempts: 0 }, { ...win("good"), attempts: 0 }] });
    await flushGameResults();
    expect(usePendingGames.getState().wins).toEqual([]);
  });
});
