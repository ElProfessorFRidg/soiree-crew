import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ calls: [] as string[], fail: new Map<string, unknown>() }));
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
      return { crew: { id: "new" }, crewId: "c" };
    },
  };
});
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
vi.mock("./session", () => ({ sessionStillCurrent: () => true, useSession: { getState: () => ({ session: { userId: "me" } }) } }));
vi.mock("@/onboarding/firstRunMarks", () => ({ markFirstRun: () => undefined }));
vi.mock("@/reminders/reminders", () => ({ refreshReminders: async () => undefined, cancelHomeCheck: async () => undefined, notifyRecapReady: async () => undefined, scheduleHomeCheck: async () => undefined }));

import { ApiError } from "./api";
import { acceptInvite, createCrew, createParty, leaveCrew, respondToParty, setPartyStatus, useCrewData, type Crew, type LiveParty, type Party } from "./crewData";

const offline = new Error("offline");
const party = (id: string) => ({ id, myResponse: "invited" }) as Party;
const answers = () => useCrewData.getState().parties.map((p) => p.myResponse);

beforeEach(() => {
  http.calls = [];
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
    await expect(acceptInvite("abcd1234")).resolves.toMatchObject({ crewId: "c" });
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

describe("creating a party again after a lost answer", () => {
  const input = { id: "p", crewId: "c", name: "Samedi", mood: "party", kind: "party", startsAt: 1, endsAt: 2 } as const;
  it("finds it already there", async () => {
    http.fail.set("POST /v1/parties", new ApiError({ kind: "http", code: "exists" } as never));
    await expect(createParty(input)).resolves.toBeUndefined();
  });
  it("still fails for any other reason", async () => {
    http.fail.set("POST /v1/parties", new ApiError({ kind: "timeout" } as never));
    await expect(createParty(input)).rejects.toThrow("timeout");
  });
});
