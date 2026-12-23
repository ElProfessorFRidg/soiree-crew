import { describe, expect, it, vi } from "vitest";

vi.mock("./crewData", () => ({ useCrewData: () => [], useLiveParty: () => null }));
vi.mock("@/state/store", () => ({ useAppStore: Object.assign(() => null, { getState: () => ({ lastCrewId: null }), setState: () => undefined }) }));

import { chooseCrew } from "./defaultCrew";

const crews = [{ id: "lycee" }, { id: "coloc" }, { id: "boulot" }];

describe("the crew a screen opens on", () => {
  it("is the one asked for, then tonight's, then the last one looked at, then the first", () => {
    expect(chooseCrew(crews, "boulot", "coloc", "lycee")?.id).toBe("boulot");
    expect(chooseCrew(crews, undefined, "coloc", "boulot")?.id).toBe("coloc");
    expect(chooseCrew(crews, undefined, undefined, "boulot")?.id).toBe("boulot");
    expect(chooseCrew(crews, undefined, undefined, null)?.id).toBe("lycee");
  });

  it("skips a crew I am not in", () => {
    expect(chooseCrew(crews, "left", "someone-elses", "coloc")?.id).toBe("coloc");
    expect(chooseCrew(crews, "left", undefined, "left")?.id).toBe("lycee");
    expect(chooseCrew([], "left", "left", "left")).toBeNull();
  });
});
