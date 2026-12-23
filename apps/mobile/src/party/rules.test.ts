import { describe, expect, it } from "vitest";
import { currentParty, endedParty, eveningStart, homeActionParty, homeCheckPlan, homeCheckView, homeStill, hostsAtHome, liveRoute, paceTrend, planActions, silenceMs, wasThere, type PartyTimes } from "./rules";

const HOUR = 3_600_000;
const at = (hour: number, minute = 0, day = 19) => new Date(2026, 11, day, hour, minute).getTime();
interface P extends PartyTimes {
  id: string;
  crewId: string;
  createdBy: string;
}
const night = (id: string, change: Partial<P> = {}): P => ({
  id, crewId: "c", createdBy: "me", kind: "party", myResponse: "going", startsAt: at(21), endsAt: at(27), closedAt: null, myArrivedAt: at(21, 30), ...change,
});

describe("the party I am at", () => {
  it("is the one that started last, as on the server, whatever the order of the list", () => {
    const early = night("birthday", { startsAt: at(19) });
    const late = night("bar", { startsAt: at(22) });
    expect(currentParty([early, late], at(21))?.id).toBe("birthday");
    expect(currentParty([early, late], at(23))?.id).toBe("bar");
    expect(currentParty([late, early], at(23))?.id).toBe("bar");
  });

  it("is a night out before the trip it belongs to", () => {
    const trip = night("trip", { kind: "trip", startsAt: at(18), endsAt: at(18, 0, 21) });
    const out = night("out", { startsAt: at(17), endsAt: at(27) });
    expect(currentParty([trip, out], at(23))?.id).toBe("out");
    expect(currentParty([trip], at(23))?.id).toBe("trip");
  });

  it("is none before the start, after the end, once closed or without a yes", () => {
    expect(currentParty([night("a")], at(20))).toBeNull();
    expect(currentParty([night("a")], at(28))).toBeNull();
    expect(currentParty([night("a", { closedAt: at(22) })], at(23))).toBeNull();
    expect(currentParty([night("a", { myResponse: "invited" })], at(23))).toBeNull();
  });
});

describe("the night that just ended", () => {
  it("is asked about for twelve hours, only to someone who gave a sign of being there", () => {
    expect(endedParty([night("a")], at(28))?.id).toBe("a");
    expect(endedParty([night("a", { myArrivedAt: null })], at(28))).toBeNull();
    expect(endedParty([night("a")], at(27) + 12 * HOUR)).toBeNull();
    expect(endedParty([night("a", { kind: "trip" })], at(28))).toBeNull();
  });

  it("still counts on a server that does not say who arrived", () => {
    const { myArrivedAt: _, ...old } = night("a");
    expect(endedParty([old], at(28))?.id).toBe("a");
  });

  it("takes the 'I'm home' tapped after the planned end", () => {
    expect(homeActionParty([night("a")], at(23))?.id).toBe("a");
    expect(homeActionParty([night("a")], at(28))?.id).toBe("a");
    expect(homeActionParty([night("a", { myArrivedAt: null })], at(28))?.id).toBe("a");
    expect(homeActionParty([night("a")], at(27) + 13 * HOUR)).toBeNull();
    expect(homeActionParty([night("a", { startsAt: at(21, 0, 25), endsAt: at(27, 0, 25) })], at(23))).toBeNull();
  });
});

describe("who was there", () => {
  const member = (userId: string, change: object = {}) => ({ userId, response: "going", homeSafeAt: null, arrivedAt: at(22), lastActivityAt: at(23), ...change });

  it("takes a sign from the person, not a yes to the invitation", () => {
    expect(wasThere(member("a"))).toBe(true);
    expect(wasThere(member("a", { arrivedAt: undefined }))).toBe(true);
    expect(wasThere(member("a", { arrivedAt: null, lastActivityAt: null }))).toBe(false);
  });

  it("neither asks nor names someone who stayed home", () => {
    const sofa = member("ines", { arrivedAt: null, lastActivityAt: null });
    expect(homeCheckView([member("me"), member("jade"), sofa, member("tom", { homeSafeAt: at(25) }), member("no", { response: "declined" })], "me")).toEqual({ asked: true, missing: [member("jade")] });
    expect(homeCheckView([sofa, member("jade")], "ines").asked).toBe(false);
    expect(homeCheckView([member("me", { homeSafeAt: at(25) })], "me")).toEqual({ asked: false, missing: [] });
  });

  it("counts a silence from the last sign of the person, not from the last drink", () => {
    expect(silenceMs({ lastActivityAt: at(22) }, at(23))).toBe(HOUR);
    expect(silenceMs({ lastActivityAt: at(22), lastSeenAt: at(22, 50) }, at(23))).toBe(HOUR / 6);
    expect(silenceMs({ lastActivityAt: null, lastSeenAt: null }, at(23))).toBe(0);
  });

  it("forgets a 'home' said on an earlier evening of a trip, and only there", () => {
    const friday = at(25);
    expect(homeStill(friday, "trip", at(26))).toBe(friday);
    expect(homeStill(friday, "trip", at(22, 0, 20))).toBeNull();
    expect(homeStill(friday, "party", at(22, 0, 20))).toBe(friday);
    expect(homeStill(null, "trip", at(26))).toBeNull();
  });
});

describe("the phone's own 'are you home?' question", () => {
  const plan = (change: Partial<P>, me: { homeSafeAt: number | null; loggedAt: number | null } = { homeSafeAt: null, loggedAt: null }) => homeCheckPlan(night("a", change), me, at(23));

  it("waits for the end of a night I am at, and goes once I am home", () => {
    expect(plan({})).toBe("ask");
    expect(plan({ myArrivedAt: undefined })).toBe("ask");
    expect(plan({}, { homeSafeAt: at(22), loggedAt: null })).toBe("drop");
  });

  it("leaves alone someone who never came, until they log something on this phone", () => {
    expect(plan({ myArrivedAt: null })).toBe("leave");
    expect(plan({ myArrivedAt: null }, { homeSafeAt: null, loggedAt: at(20) })).toBe("leave");
    expect(plan({ myArrivedAt: null }, { homeSafeAt: null, loggedAt: at(22) })).toBe("ask");
  });

  it("has nothing to say on a trip or outside the party", () => {
    expect(plan({ kind: "trip" })).toBe("leave");
    expect(plan({ closedAt: at(22) })).toBe("leave");
  });
});

describe("what whoever runs the party can do", () => {
  const actions = (change: Partial<P>, who: { me: string; crewRole: "admin" | "member" | undefined }, now: number) => planActions(night("a", change), who, now);
  const none = { move: false, cancel: false, close: false, undoClose: false, reopen: false };

  it("moves or calls off a party before it starts, and ends it once it goes on", () => {
    expect(actions({}, { me: "me", crewRole: "member" }, at(20))).toEqual({ ...none, move: true, cancel: true });
    expect(actions({}, { me: "me", crewRole: "member" }, at(22))).toEqual({ ...none, close: true, undoClose: true });
    expect(actions({}, { me: "boss", crewRole: "admin" }, at(22)).close).toBe(true);
    expect(actions({ closedAt: at(22) }, { me: "me", crewRole: "admin" }, at(23))).toEqual(none);
  });

  it("takes back a party ended a moment ago, while its planned end is ahead", () => {
    const boss = { me: "me", crewRole: "member" } as const;
    expect(actions({ closedAt: at(22) }, boss, at(22, 20))).toEqual({ ...none, reopen: true });
    expect(actions({ closedAt: at(22) }, boss, at(22, 31))).toEqual(none);
    expect(actions({ closedAt: at(26, 50) }, boss, at(27, 5))).toEqual(none);
    expect(actions({ closedAt: at(22) }, { me: "sam", crewRole: "member" }, at(22, 20))).toEqual(none);
  });

  it("offers nothing to anyone else", () => {
    expect(actions({}, { me: "sam", crewRole: "member" }, at(20))).toEqual(none);
    expect(actions({}, { me: "sam", crewRole: "member" }, at(22))).toEqual(none);
    expect(actions({}, { me: "me", crewRole: undefined }, at(22))).toEqual(none);
  });

  it("offers an older server only what it knows", () => {
    expect(actions({ myArrivedAt: undefined }, { me: "me", crewRole: "member" }, at(20))).toEqual(none);
    expect(actions({ myArrivedAt: undefined }, { me: "me", crewRole: "member" }, at(22))).toEqual({ ...none, close: true });
  });
});

describe("a pace", () => {
  it("needs two drinks in an hour before it says anything", () => {
    expect(paceTrend(null)).toBeNull();
    expect(paceTrend({ lastHour: 1, previousHour: 0 })).toBeNull();
    expect(paceTrend({ lastHour: 0, previousHour: 1 })).toBeNull();
    expect(paceTrend({ lastHour: 2, previousHour: 2 })).toBeNull();
    expect(paceTrend({ lastHour: 3, previousHour: 1 })).toBe("up");
    expect(paceTrend({ lastHour: 0, previousHour: 2 })).toBe("down");
  });
});

describe("where the evening starts", () => {
  it("is the party's start for a night, and nothing for a trip: each day has its own evening", () => {
    expect(eveningStart(night("a"))).toBe(at(21));
    expect(eveningStart(night("a", { kind: "trip" }))).toBeNull();
    expect(eveningStart(null)).toBeNull();
  });
});

describe("the way to a screen about one thing", () => {
  it("always carries its id", () => {
    expect(liveRoute("p1")).toEqual({ pathname: "/live", params: { id: "p1" } });
  });
});

describe("a party at home", () => {
  const home = { place: { kind: "home", hostId: "me" } };

  it("asks everyone but the person who lives there whether they got home", () => {
    const there = (userId: string) => ({ userId, response: "going", homeSafeAt: null, arrivedAt: at(21, 30), lastActivityAt: null });
    expect(homeCheckView([there("me"), there("jade")], "me", home)).toEqual({ asked: false, missing: [there("jade")] });
    expect(homeCheckView([there("me"), there("jade")], "jade", home)).toEqual({ asked: true, missing: [] });
    expect(homeCheckPlan(night("a"), { homeSafeAt: null, loggedAt: null, hosts: true }, at(23))).toBe("drop");
    expect(homeCheckPlan(night("a"), { homeSafeAt: null, loggedAt: null, hosts: false }, at(23))).toBe("ask");
  });

  it("has no host at home in a bar, or when nobody said whose place it is", () => {
    expect(hostsAtHome(home, "me")).toBe(true);
    expect(hostsAtHome({ place: { kind: "home", hostId: null } }, undefined)).toBe(false);
    expect(hostsAtHome({ place: { kind: "venue" } }, "me")).toBe(false);
    expect(hostsAtHome({}, "me")).toBe(false);
  });
});

describe("a party without a crew", () => {
  it("is run by whoever launched it, and by nobody else", () => {
    const party = { ...night("a"), withoutCrew: true };
    expect(planActions(party, { me: "me", crewRole: undefined }, at(23))).toMatchObject({ close: true });
    expect(planActions(party, { me: "tom", crewRole: undefined }, at(23))).toEqual({ move: false, cancel: false, close: false, undoClose: false, reopen: false });
    expect(planActions({ ...party, createdBy: undefined }, { me: undefined, crewRole: undefined }, at(23))).toMatchObject({ close: false });
  });
});
