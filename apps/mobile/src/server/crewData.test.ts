import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ calls: [] as string[], fail: new Map<string, unknown>(), answer: new Map<string, unknown>() }));
const phone = vi.hoisted(() => ({ asks: [] as string[], drops: [] as string[], recaps: [] as string[], takenBack: [] as string[] }));
vi.mock("./api", () => {
  class ApiError extends Error {
    constructor(readonly failure: { kind: string; code?: string }) {
      super(failure.code ?? failure.kind);
    }
  }
  return {
    ApiError,
    api: async (path: string, options: { method?: string } = {}) => {
      const call = `${options.method ?? "GET"} ${path}`;
      http.calls.push(call);
      if (http.fail.has(call)) throw http.fail.get(call);
      return http.answer.get(call) ?? { crew: { id: "new" }, crewId: "c" };
    },
  };
});
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
vi.mock("./session", () => ({ sessionStillCurrent: () => true, useSession: { getState: () => ({ session: { userId: "me" } }) } }));
vi.mock("@/onboarding/firstRunMarks", () => ({ markFirstRun: () => undefined }));
vi.mock("@/reminders/reminders", () => ({
  refreshReminders: async () => undefined,
  cancelHomeCheck: async (id: string) => void phone.drops.push(id),
  notifyRecapReady: async ({ id }: { id: string }) => void phone.recaps.push(id),
  scheduleHomeCheck: async ({ id, endsAt }: { id: string; endsAt: number }) => void phone.asks.push(`${id} ${endsAt}`),
  takeBackRecap: async (id: string) => void phone.takenBack.push(id),
}));

import { ApiError } from "./api";
import { acceptInvite, cancelParty, createCrew, createParty, deleteCrew, leaveCrew, moveParty, planHomeCheck, refreshParties, reopenParty, respondToParty, sayStillOut, setPartyStatus, useCrewData, type Crew, type LiveParty, type Party } from "./crewData";

const offline = new Error("offline");
const party = (id: string) => ({ id, myResponse: "invited" }) as Party;
const answers = () => useCrewData.getState().parties.map((p) => p.myResponse);

beforeEach(() => {
  http.calls = [];
  http.answer = new Map();
  Object.assign(phone, { asks: [], drops: [], recaps: [], takenBack: [] });
  http.fail = new Map<string, unknown>([["GET /v1/crews", offline], ["GET /v1/parties", offline], ["GET /v1/parties/a/live", offline]]);
  useCrewData.setState({
    crews: [{ id: "c" } as Crew],
    parties: [party("a"), party("b")],
    live: { a: { members: [{ userId: "me", homeSafeAt: null, designatedDriver: false }, { userId: "ana", homeSafeAt: null }] } as LiveParty },
  });
});

describe("a write the server took, when the refresh after it fails", () => {
  it("is not reported as a failure", async () => {
    await expect(createCrew("Les nuls")).resolves.toBe("new");
    await expect(acceptInvite("abcd1234")).resolves.toBe("c");
    await expect(leaveCrew("c")).resolves.toBeUndefined();
    expect(useCrewData.getState().crews).toEqual([]);
  });

  it("keeps the answer to an invitation", async () => {
    await respondToParty("a", "going");
    expect(answers()).toEqual(["going", "invited"]);
  });

  it("shows that I am home, for me alone", async () => {
    await setPartyStatus("a", { homeSafe: true });
    const [me, ana] = useCrewData.getState().live.a!.members;
    expect(me!.homeSafeAt).toEqual(expect.any(Number));
    expect(ana!.homeSafeAt).toBeNull();
  });
});

describe("a write the server refused", () => {
  it("takes back that answer only", async () => {
    http.fail.set("POST /v1/parties/a/response", offline);
    const refused = respondToParty("a", "going");
    await respondToParty("b", "declined");
    await expect(refused).rejects.toBe(offline);
    expect(answers()).toEqual(["invited", "declined"]);
  });
});

describe("a crew I am no longer in", () => {
  it.each([["left", leaveCrew], ["deleted", deleteCrew]] as const)("takes its nights with it once %s, but not one I am a guest at", async (_how, drop) => {
    useCrewData.setState({
      parties: [
        { ...party("friday"), crewId: "c" },
        { ...party("guest"), crewId: "c", guest: { invitedBy: "Tom", mayBringCrew: false } },
        { ...party("other"), crewId: "d" },
      ],
    });
    await drop("c");
    expect(useCrewData.getState().parties.map((p) => p.id)).toEqual(["guest", "other"]);
    expect(phone.drops).toEqual(["friday"]);
    expect(http.calls).toContain("GET /v1/parties");
  });
});

describe("creating a party again after a lost answer", () => {
  const input = { id: "p", crewId: "c", name: "Samedi", mood: "party", kind: "party", startsAt: 1, endsAt: 2, place: "" } as const;
  it("finds it already there", async () => {
    http.fail.set("POST /v1/parties", new ApiError({ kind: "http", code: "exists" } as never));
    await expect(createParty(input)).resolves.toBeUndefined();
  });
  it("still fails for any other reason", async () => {
    http.fail.set("POST /v1/parties", new ApiError({ kind: "timeout" } as never));
    await expect(createParty(input)).rejects.toThrow("timeout");
  });
});

describe("the question at the end of the night (N-25)", () => {
  const HOUR = 3_600_000;
  const now = Date.now();
  const night = (id: string, change: Partial<Party> = {}) =>
    ({ id, crewId: "c", name: id, mood: "party", kind: "party", myResponse: "going", startsAt: now - 3 * HOUR, endsAt: now + 3 * HOUR, closedAt: null, live: true, myArrivedAt: now - 2 * HOUR, ...change }) as Party;
  const serve = async (...parties: Party[]) => {
    http.fail.clear();
    http.answer.set("GET /v1/parties", { parties });
    for (const p of parties) http.answer.set(`GET /v1/parties/${p.id}/live`, { party: p, members: [{ userId: "me", homeSafeAt: null }], serverTime: now });
    await refreshParties();
  };

  it("is about the party I am at, one question when two overlap", async () => {
    await serve(night("birthday", { startsAt: now - 5 * HOUR }), night("bar"));
    expect(phone.asks).toEqual([`bar ${now + 3 * HOUR}`]);
    expect(phone.drops).toContain("birthday");
    expect(http.calls).toContain("GET /v1/parties/bar/live");
  });

  it("is not for someone who said yes and stayed home, nor for a trip", async () => {
    await serve(night("sofa", { myArrivedAt: null }));
    await serve(night("trip", { kind: "trip" }));
    expect(phone.asks).toEqual([]);
  });

  it("is for someone who logs a drink there without network", async () => {
    useCrewData.setState({ parties: [night("basement", { myArrivedAt: null })], live: {} });
    await planHomeCheck(now);
    expect(phone.asks).toEqual([`basement ${now + 3 * HOUR}`]);
  });

  it("goes away with the party: declined, or gone from the list", async () => {
    await serve(night("a"), night("b", { startsAt: now + HOUR, live: false }));
    phone.drops = [];
    await respondToParty("a", "declined");
    expect(phone.drops).toContain("a");
    phone.drops = [];
    await serve(night("a", { myResponse: "declined" }));
    expect(phone.drops).toEqual(["b"]);
  });

  it("comes back an hour later for someone still out, whatever the server does with it", async () => {
    await serve(night("late", { endsAt: now - 60_000, live: false }));
    phone.asks = [];
    await sayStillOut("late");
    expect(http.calls).toContain("POST /v1/parties/late/status");
    expect(phone.asks).toHaveLength(1);
    expect(Number(phone.asks[0]!.split(" ")[1])).toBeGreaterThanOrEqual(now + HOUR);
  });

  it("says a recap is ready to those who were there, and takes it back when the party goes on", async () => {
    await serve(night("over", { closedAt: now - HOUR, live: false }), night("sofa", { closedAt: now - HOUR, live: false, myArrivedAt: null }));
    expect(phone.recaps).toEqual(["over"]);
    await serve(night("over"));
    expect(phone.takenBack).toContain("over");
  });
});

describe("a party its creator changes (O-40)", () => {
  beforeEach(() => useCrewData.setState({ parties: [{ ...party("a"), startsAt: 1, endsAt: 2 }, party("b")] }));

  it("moves on the phone once the server took it, not before", async () => {
    await moveParty("a", { startsAt: 10, endsAt: 20, place: "Le Zinc" });
    expect(http.calls).toContain("PATCH /v1/parties/a/settings");
    expect(useCrewData.getState().parties[0]).toMatchObject({ startsAt: 10, endsAt: 20, place: "Le Zinc" });
    http.fail.set("PATCH /v1/parties/a/settings", offline);
    await expect(moveParty("a", { startsAt: 30, endsAt: 40, place: "Ailleurs" })).rejects.toBe(offline);
    expect(useCrewData.getState().parties[0]).toMatchObject({ startsAt: 10, endsAt: 20, place: "Le Zinc" });
  });

  it("goes away once cancelled, and stays when the server says no", async () => {
    http.fail.set("DELETE /v1/parties/b", offline);
    await expect(cancelParty("b")).rejects.toBe(offline);
    await cancelParty("a");
    expect(useCrewData.getState().parties.map((p) => p.id)).toEqual(["b"]);
    expect(phone.drops).toContain("a");
  });

  it("goes on again when its end is taken back", async () => {
    useCrewData.setState({ parties: [{ ...party("a"), closedAt: 5, live: false }] });
    await reopenParty("a");
    expect(http.calls).toContain("POST /v1/parties/a/reopen");
    expect(useCrewData.getState().parties[0]).toMatchObject({ closedAt: null, live: true });
  });
});
