import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as { id: string; partyId?: string; location?: object }[]);
const answer = vi.hoisted(() => ({ next: (): Promise<{ ids: string[]; reached?: string[] }> => Promise.resolve({ ids: ["alert"], reached: ["Tom"] }) }));
vi.mock("./radarData", () => ({
  sendSos: (input: { id: string }) => {
    sent.push(input);
    return answer.next();
  },
}));
const position = vi.hoisted(() => ({ next: (): Promise<object | null> => Promise.resolve({ ok: false }) }));
vi.mock("./venueData", () => ({ currentFix: () => position.next() }));
vi.mock("./api", () => ({
  ApiError: class extends Error {
    constructor(readonly failure: object) {
      super();
    }
  },
}));
vi.mock("@/state/store", () => {
  let n = 0;
  return { newId: () => `id-${++n}` };
});

import { ApiError } from "./api";
import { closeSosAlert, raiseSos, retrySos, SAME_ALERT_MS, useSosAlert } from "./sosAlert";

const here = { ok: true, fix: { lat: 48.8, lng: 2.3, accuracy: 12, mocked: false } };
const status = () => useSosAlert.getState().status;

beforeEach(() => {
  vi.useFakeTimers();
  sent.length = 0;
  answer.next = () => Promise.resolve({ ids: ["alert"], reached: ["Tom"] });
  position.next = () => Promise.resolve({ ok: false });
  closeSosAlert();
});
afterEach(() => vi.useRealTimers());

describe("my SOS", () => {
  it("is sending, then sent, with the position when there is one", async () => {
    position.next = () => Promise.resolve(here);
    const done = raiseSos("party");
    expect(status()).toBe("sending");
    await done;
    expect(status()).toBe("sent");
    expect(sent).toEqual([{ id: expect.any(String) as string, partyId: "party", location: { lat: 48.8, lng: 2.3, accuracy: 12 } }]);
  });

  it("leaves without a position when the phone does not find one in time", async () => {
    position.next = () => new Promise(() => undefined);
    const done = raiseSos();
    await vi.advanceTimersByTimeAsync(5_000);
    await done;
    expect(status()).toBe("sent");
    expect(sent[0]).not.toHaveProperty("location");
  });

  it("ignores a second press while it is on its way", async () => {
    const done = raiseSos();
    await raiseSos();
    await done;
    expect(sent).toHaveLength(1);
  });

  it("keeps its id, party and position on every retry", async () => {
    position.next = () => Promise.resolve(here);
    answer.next = () => Promise.reject(new Error("offline"));
    await raiseSos("party");
    expect(status()).toBe("failed");
    position.next = () => Promise.resolve({ ok: false });
    await retrySos();
    answer.next = () => Promise.resolve({ ids: ["alert"], reached: ["Tom"] });
    await retrySos();
    expect(status()).toBe("sent");
    expect(sent).toHaveLength(3);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[2]).toEqual(sent[0]);
  });

  it("is a new alert at each new press, after a failure too", async () => {
    await raiseSos();
    answer.next = () => Promise.reject(new Error("offline"));
    await raiseSos();
    await raiseSos();
    closeSosAlert();
    await raiseSos();
    expect(new Set(sent.map((s) => s.id)).size).toBe(4);
  });

  it("is a new alert when the retry comes long after: the first one may be settled since", async () => {
    answer.next = () => Promise.reject(new Error("offline"));
    await raiseSos("party");
    await vi.advanceTimersByTimeAsync(SAME_ALERT_MS);
    await retrySos();
    expect(sent[1]!.id).not.toBe(sent[0]!.id);
    expect(sent[1]!.partyId).toBe("party");
  });

  it("has nothing to retry unless it failed", async () => {
    await retrySos();
    await raiseSos();
    await retrySos();
    expect(sent).toHaveLength(1);
  });

  it("never says sent when the server alerted nobody", async () => {
    answer.next = () => Promise.resolve({ ids: [] });
    await raiseSos();
    expect(status()).toBe("nobody");
    answer.next = () => Promise.reject(new ApiError({ kind: "http", status: 409, code: "nobody_to_alert" }));
    await raiseSos();
    expect(status()).toBe("nobody");
  });

  it("keeps the names of the people told, and forgets them at the next press", async () => {
    await raiseSos();
    expect(useSosAlert.getState().reached).toEqual(["Tom"]);
    answer.next = () => Promise.reject(new Error("offline"));
    await raiseSos();
    expect(useSosAlert.getState()).toMatchObject({ status: "failed", reached: [] });
  });

  it("says nothing about the alert of an account that left the phone", async () => {
    const done = raiseSos();
    closeSosAlert();
    await done;
    expect(status()).toBe("idle");
    expect(sent).toEqual([]);
  });
});
