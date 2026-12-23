import { describe, expect, it } from "vitest";
import type { Party } from "@/server/crewData";
import { birthdayParty, declineKey, inviteTonight, partyOn, placeOnMap, placeToShow, splitParties, whoIsOutText } from "./nights";

const HOUR = 3_600_000;
const now = new Date(2026, 11, 22, 18, 0).getTime();
const party = (id: string, over: Partial<Party> = {}): Party => ({
  id, crewId: "coloc", name: id, mood: "party", kind: "party", startsAt: now + 3 * HOUR, endsAt: now + 9 * HOUR, closedAt: null, live: false, myResponse: "going", ...over,
});
const ids = (parties: Party[]) => parties.map((p) => p.id);

describe("who is out tonight, in words", () => {
  const status = (night: string, value: "going_out" | "maybe" | "home" | "unavailable") => ({ night, status: value });
  it("says nobody answered only when nobody did", () => {
    expect(whoIsOutText([], "2026-12-22")).toBe("radar.nobody");
    expect(whoIsOutText([status("2026-12-23", "going_out")], "2026-12-22")).toBe("radar.nobody");
  });
  it("says nobody is going out once someone answered", () => {
    expect(whoIsOutText([status("2026-12-22", "home"), status("2026-12-22", "unavailable")], "2026-12-22")).toBe("radar.nobodyOut");
  });
  it("leaves it to the faces when someone is", () => {
    expect(whoIsOutText([status("2026-12-22", "home"), status("2026-12-22", "maybe")], "2026-12-22")).toBeNull();
  });
});

describe("the parties of the Crew tab", () => {
  it("keeps only what waits for an answer among the invitations", () => {
    const split = splitParties([party("asked", { myResponse: "invited" }), party("no", { myResponse: "declined" }), party("yes")], now);
    expect([ids(split.invitations), ids(split.going), ids(split.declined)]).toEqual([["asked"], ["yes"], ["no"]]);
  });
  it("keeps a party I may bring a crew to, until I say no", () => {
    const guest = { invitedBy: "Tom", mayBringCrew: true };
    const split = splitParties([party("bring", { guest }), party("no", { guest, myResponse: "declined" })], now);
    expect([ids(split.invitations), ids(split.going), ids(split.declined)]).toEqual([["bring"], [], ["no"]]);
  });
  it("lists the nights to come in order, without the ones that are over", () => {
    const split = splitParties(
      [party("late", { startsAt: now + 30 * HOUR, endsAt: now + 36 * HOUR }), party("soon"), party("closed", { closedAt: now - HOUR }), party("past", { endsAt: now - HOUR, myResponse: "invited" })],
      now,
    );
    expect([ids(split.invitations), ids(split.going), ids(split.declined)]).toEqual([[], ["soon", "late"], []]);
  });
});

describe("tonight's unanswered invitation", () => {
  const asked = (id: string, startsAt: number) => party(id, { myResponse: "invited", startsAt, endsAt: startsAt + 6 * HOUR });
  it("is the one under way, then tonight's, never tomorrow's", () => {
    expect(inviteTonight([asked("tomorrow", now + 27 * HOUR)], now)).toBeNull();
    expect(inviteTonight([asked("tomorrow", now + 27 * HOUR), asked("tonight", now + 3 * HOUR)], now)?.id).toBe("tonight");
    expect(inviteTonight([asked("tonight", now + 3 * HOUR), asked("live", now - HOUR)], now)?.id).toBe("live");
  });
  it("goes once I answered", () => {
    expect(inviteTonight([party("yes", { startsAt: now - HOUR })], now)).toBeNull();
  });
});

describe("the party of a birthday", () => {
  const jade = { name: "Jade", date: "2026-12-24" };
  const on = (day: number, hour = 21) => ({ startsAt: new Date(2026, 11, day, hour).getTime(), endsAt: new Date(2026, 11, day, hour + 5).getTime() });
  it("is the crew's birthday party of that night, whatever its name", () => {
    const parties = [party("other-crew", { crewId: "lycee", mood: "birthday", ...on(24) }), party("drinks", on(24)), party("surprise", { mood: "birthday", ...on(24) })];
    expect(birthdayParty(parties, "coloc", jade)?.id).toBe("surprise");
    expect(birthdayParty(parties.slice(0, 2), "coloc", jade)).toBeNull();
  });
  it("counts a start after midnight with the evening before", () => {
    expect(birthdayParty([party("late", { mood: "birthday", ...on(25, 1) })], "coloc", jade)?.id).toBe("late");
  });
  it("is found on another night of the week when it carries their name", () => {
    const saturday = party("sat", { name: "Anniv de Jade", mood: "birthday", ...on(26) });
    expect(birthdayParty([saturday], "coloc", jade)?.id).toBe("sat");
    expect(birthdayParty([saturday], "coloc", { name: "Tom", date: "2026-12-25" })).toBeNull();
    expect(birthdayParty([saturday], "coloc", { name: "Jade", date: "2027-01-15" })).toBeNull();
  });
});

describe("saying no", () => {
  const at = (day: number, hour: number) => new Date(2026, 5, day, hour).getTime();

  it("says tonight only of a party of tonight", () => {
    expect(declineKey({ startsAt: at(20, 21) }, at(20, 18))).toBe("crew.declined");
    // After midnight it is still the same night.
    expect(declineKey({ startsAt: at(21, 1) }, at(20, 23))).toBe("crew.declined");
    expect(declineKey({ startsAt: at(20, 21) }, at(21, 2))).toBe("crew.declined");
    expect(declineKey({ startsAt: at(26, 21) }, at(20, 18))).toBe("crew.declinedLater");
  });
});

describe("where a party is", () => {
  it("is not said twice when the name says it already", () => {
    expect(placeToShow({ name: "Soirée du vendredi, Le Zinc", place: "Le Zinc" })).toBeNull();
    expect(placeToShow({ name: "Raclette", place: " Chez Ana " })).toBe("Chez Ana");
    expect(placeToShow({ name: "Raclette", place: "" })).toBeNull();
    // A server that does not know places yet.
    expect(placeToShow({ name: "Raclette" })).toBeNull();
  });

  it("is found on the crew's map whatever the case, and never guessed", () => {
    const venues = [{ name: "Le Zinc" }, { name: "Chez Bob" }];
    expect(placeOnMap("le zinc ", venues)).toBe(venues[0]);
    expect(placeOnMap("Zinc", venues)).toBeNull();
    expect(placeOnMap("", venues)).toBeNull();
    expect(placeOnMap("Le Zinc", undefined)).toBeNull();
  });
});

describe("two parties the same night", () => {
  const evening = new Date(2026, 11, 22, 0, 0).getTime();
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0).getTime();
  it("finds what the crew already has that evening, past midnight included", () => {
    expect(partyOn([party("a", { crewId: "c", startsAt: at(22, 20) })], "c", evening)?.id).toBe("a");
    expect(partyOn([party("late", { crewId: "c", startsAt: at(23, 1) })], "c", evening)?.id).toBe("late");
  });
  it("leaves out another crew, another evening and a party that is over", () => {
    const others = [party("crew", { crewId: "x", startsAt: at(22, 20) }), party("next", { crewId: "c", startsAt: at(23, 20) }), party("over", { crewId: "c", startsAt: at(22, 20), closedAt: at(22, 23) })];
    expect(partyOn(others, "c", evening)).toBeNull();
  });
});
