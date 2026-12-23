import { describe, expect, it } from "vitest";
import { foundBy, foundByInput } from "./visibility";

describe("who can really find me", () => {
  it("says nobody as soon as one of the two stored values shuts strangers out", () => {
    expect(foundBy("friends", "search")).toBe("nobody");
    expect(foundBy("me", "username")).toBe("nobody");
    expect(foundBy("everyone", "nobody")).toBe("nobody");
  });
  it("follows the finer rule once strangers may look", () => {
    expect(foundBy("everyone", "search")).toBe("search");
    expect(foundBy("everyone", undefined)).toBe("username");
    expect(foundBy(undefined, undefined)).toBe("username");
  });
  it("stores what gives the same answer back", () => {
    for (const value of ["search", "username", "nobody"] as const) {
      const input = foundByInput(value);
      expect(foundBy(input.audiences.find, input.findable)).toBe(value);
    }
  });
});
