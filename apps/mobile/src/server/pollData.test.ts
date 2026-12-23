import { expect, it, vi } from "vitest";

const answer = vi.hoisted(() => ({ error: null as unknown }));
vi.mock("./api", () => ({
  ApiError: class ApiError extends Error {
    constructor(readonly failure: { kind: string; code?: string }) {
      super(failure.code ?? failure.kind);
    }
  },
  api: async () => {
    if (answer.error) throw answer.error;
    return { id: "p" };
  },
}));

import { ApiError } from "./api";
import { createPoll } from "./pollData";

const send = () => createPoll("c", { id: "p", title: "Vendredi", place: "", plan: "", slots: [] });

it("a poll sent again after a lost answer is the one already there", async () => {
  answer.error = new ApiError({ kind: "http", status: 409, code: "exists" });
  await expect(send()).resolves.toBeUndefined();
});

it("a poll the server did not take is a failure", async () => {
  answer.error = new ApiError({ kind: "timeout" });
  await expect(send()).rejects.toThrow("timeout");
});
