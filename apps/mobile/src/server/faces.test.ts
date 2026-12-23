import { beforeEach, describe, expect, it } from "vitest";
import { forgetFaces, rememberFaces, useFaces } from "./faces";

describe("faces of the crew (PROF-02)", () => {
  beforeEach(forgetFaces);

  it("keeps a face until its owner takes it back, and touches nobody else's", () => {
    rememberFaces([{ id: "ana", photoUrl: "a1" }, { id: "bob" }]);
    rememberFaces([{ id: "chloe", photoUrl: "c1" }]);
    expect(useFaces.getState().byId).toEqual({ ana: "a1", chloe: "c1" });
    rememberFaces([{ id: "ana" }]);
    expect(useFaces.getState().byId).toEqual({ chloe: "c1" });
  });

  it("does not redraw every avatar when a refresh brings the same links", () => {
    rememberFaces([{ id: "ana", photoUrl: "a1" }]);
    const before = useFaces.getState().byId;
    rememberFaces([{ id: "ana", photoUrl: "a1" }, { id: "bob" }]);
    expect(useFaces.getState().byId).toBe(before);
  });
});
