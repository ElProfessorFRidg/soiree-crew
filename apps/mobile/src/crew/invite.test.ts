import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(readonly failure: { kind: string; status?: number }) {
      super(failure.kind);
    }
  },
}));
vi.mock("@/server/errors", () => ({ serverMessage: (code: string) => code }));

import { ApiError } from "@/server/api";
import { inviteIsOver } from "./invite";

const http = (status: number) => new ApiError({ kind: "http", status, code: "x" });

describe("an invite waiting to be accepted", () => {
  it("is kept while the server has not answered it", () => {
    for (const error of [new ApiError({ kind: "offline" }), new ApiError({ kind: "timeout" }), http(408), http(429), http(500), http(503), new Error("bug")]) {
      expect(inviteIsOver(error)).toBe(false);
    }
  });

  it("is over once the server refused it", () => {
    for (const status of [400, 403, 404, 409, 410]) expect(inviteIsOver(http(status))).toBe(true);
  });
});
