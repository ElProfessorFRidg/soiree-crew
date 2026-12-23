import { describe, expect, it } from "vitest";
import { accountGap, ageFromBirthDate, birthDateText, bodyDraft, checklistDone, daysInMonth, legalAge, nextStep, previousStep, progress, resumeStep, visibleSteps, VISIBILITY_STEPS, type FlowContext } from "./flow";
import { CHOICE_ORDER, choicesFor, findableFor, isVisibilityKey, opensTo, VISIBILITY_ITEMS } from "./visibility";

const base: FlowContext = { signedIn: false, accountVisited: false, health: true, invited: false, notificationsSupported: true };
const member: FlowContext = { ...base, signedIn: true, accountVisited: true, invited: true };
const returning: FlowContext = { ...member, existing: true };

describe("arrival steps (O-01 to O-05, PROF-01)", () => {
  it("goes through the whole flow with an account, one question per screen", () => {
    expect(visibleSteps(member)).toEqual(["welcome", "account", "photo", "consent", "bac", "venues", "titles", "badges", "find", "presence", "crew", "notifications", "closing"]);
  });

  it("never stops on the country or the position: the first is read from the phone, the second asked where it is used", () => {
    for (const context of [base, member, returning]) {
      expect(visibleSteps(context)).not.toContain("region");
      expect(visibleSteps(context)).not.toContain("location");
      expect(visibleSteps(context)).not.toContain("birth");
    }
  });

  it("puts the crew step after the visibility screens and before the permissions", () => {
    const steps = visibleSteps(member);
    expect(steps.indexOf("crew")).toBe(steps.indexOf("presence") + 1);
    expect(steps.indexOf("crew")).toBeLessThan(steps.indexOf("notifications"));
    expect(visibleSteps(base)).not.toContain("crew");
  });

  it("asks nobody for a crew unless an invite brought them", () => {
    const alone = { ...member, invited: false };
    expect(visibleSteps(alone)).not.toContain("crew");
    expect(nextStep("presence", alone)).toBe("notifications");
    expect(visibleSteps({ ...alone, existing: true })).not.toContain("crew");
  });

  it("asks nothing about the crew once an invite opened it with the account", () => {
    expect(visibleSteps({ ...member, hasCrew: true })).not.toContain("crew");
    expect(nextStep("presence", { ...member, hasCrew: true })).toBe("notifications");
  });

  it("has no visibility screen without an account: the server keeps what was chosen", () => {
    const steps = visibleSteps(base);
    for (const key of VISIBILITY_STEPS) expect(steps).not.toContain(key);
    expect(steps).toEqual(["welcome", "photo", "consent", "bac", "notifications", "closing"]);
  });

  it("has no BAC step without the health consent, and no notification step on the web or once the phone has its answer", () => {
    expect(visibleSteps({ ...base, health: false, notificationsSupported: false })).toEqual(["welcome", "photo", "consent", "closing"]);
    expect(visibleSteps({ ...base, notificationsAnswered: true })).not.toContain("notifications");
  });

  it("asks for consent before the weight (SEC-08)", () => {
    const steps = visibleSteps(member);
    expect(steps.indexOf("consent")).toBeLessThan(steps.indexOf("bac"));
  });

  it("finishes after the closing screen", () => {
    expect(nextStep("closing", base)).toBe("done");
    expect(nextStep("bac", member)).toBe("venues");
    expect(nextStep("presence", member)).toBe("crew");
    expect(nextStep("crew", member)).toBe("notifications");
  });

  it("goes back one screen at a time, past the account form once signed in", () => {
    expect(previousStep("account", member)).toBe("welcome");
    expect(previousStep("photo", member)).toBe("welcome");
    expect(previousStep("photo", { ...member, signedIn: false })).toBe("account");
    expect(previousStep("presence", member)).toBe("find");
    expect(previousStep("closing", member)).toBe("notifications");
    expect(previousStep("welcome", base)).toBeNull();
  });

  it("counts only the steps shown after the welcome screen", () => {
    expect(progress("photo", base)).toEqual({ index: 0, total: 5 });
    expect(progress("closing", member)).toEqual({ index: 11, total: 12 });
  });
});

describe("back to an account that existed", () => {
  it("never asks again for the photo, the consent, the weight or a privacy choice", () => {
    expect(visibleSteps(returning)).toEqual(["welcome", "account", "back", "crew", "notifications"]);
    expect(visibleSteps({ ...returning, health: false })).toEqual(visibleSteps(returning));
  });

  it("is one screen when the crew and the phone's permission are there", () => {
    const settled = { ...returning, hasCrew: true, notificationsAnswered: true };
    expect(visibleSteps(settled)).toEqual(["welcome", "account", "back"]);
    expect(nextStep("back", settled)).toBe("done");
  });

  it("opens on what came back after a reinstall that kept the session, with no way back to the welcome form", () => {
    expect(resumeStep("back", { ...returning, accountVisited: false })).toBe("back");
    expect(previousStep("back", returning)).toBe("welcome");
  });
});

describe("a draft from before", () => {
  it("reopens where it was", () => {
    expect(resumeStep("consent", member)).toBe("consent");
    expect(resumeStep("welcome", base)).toBe("welcome");
  });

  it("goes on from a step that is gone to the one after it, never to the welcome", () => {
    expect(resumeStep("region", member)).toBe("venues");
    expect(resumeStep("region", base)).toBe("notifications");
    expect(resumeStep("location", member)).toBe("closing");
    expect(resumeStep("crew", { ...member, hasCrew: true })).toBe("notifications");
    expect(resumeStep("notifications", { ...returning, hasCrew: true, notificationsAnswered: true })).toBe("back");
  });

  it("puts an old date-of-birth step where the date is asked now", () => {
    expect(resumeStep("birth", base)).toBe("welcome");
    expect(resumeStep("birth", { ...base, accountVisited: true })).toBe("account");
    expect(resumeStep("birth", member)).toBe("photo");
  });
});

describe("what the new-account form still needs", () => {
  const now = Date.UTC(2026, 11, 22);
  const full = { birthDate: "2000-01-01", firstName: "Léa", usernameOk: true, passwordOk: true };
  it("names the first missing thing, in the order of the form", () => {
    expect(accountGap({ birthDate: null, firstName: "", usernameOk: false, passwordOk: false }, 18, now)).toBe("birth");
    expect(accountGap({ ...full, firstName: "  " }, 18, now)).toBe("firstName");
    expect(accountGap({ ...full, usernameOk: false }, 18, now)).toBe("username");
    expect(accountGap({ ...full, passwordOk: false }, 18, now)).toBe("password");
    expect(accountGap(full, 18, now)).toBeNull();
  });
  it("follows the age of the country", () => {
    const nineteen = { ...full, birthDate: "2007-03-01" };
    expect(accountGap(nineteen, legalAge("FR"), now)).toBeNull();
    expect(accountGap(nineteen, legalAge("US-CA"), now)).toBe("tooYoung");
  });
});

describe("first days", () => {
  it("asks 21 in the United States and 18 elsewhere", () => {
    expect(legalAge("US-CA")).toBe(21);
    expect(legalAge("FR")).toBe(18);
  });

  it("closes the checklist only once everything is ticked", () => {
    const done = { hasLogged: true, invited: true, played: true, canReturn: null };
    expect(checklistDone({ ...done, played: false })).toBe(false);
    expect(checklistDone(done)).toBe(true);
    expect(checklistDone({ ...done, canReturn: false })).toBe(false);
    expect(checklistDone({ ...done, canReturn: true })).toBe(true);
  });
});

describe("date of birth (O-02)", () => {
  const now = Date.UTC(2026, 10, 12);
  it("counts whole years on the day", () => {
    expect(ageFromBirthDate("2008-11-12", now)).toBe(18);
    expect(ageFromBirthDate("2008-11-13", now)).toBe(17);
    expect(ageFromBirthDate("2000-02-29", now)).toBe(26);
  });
  it("refuses text that is not a day", () => {
    expect(ageFromBirthDate("2001-02-30", now)).toBeNull();
    expect(ageFromBirthDate("1800-01-01", now)).toBeNull();
    expect(ageFromBirthDate("soon", now)).toBeNull();
  });
  it("writes and measures dates the way the server reads them", () => {
    expect(birthDateText(1996, 5, 2)).toBe("1996-05-02");
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
  });
});

describe("the body profile shown on the way in", () => {
  const defaults = { weightKg: 70, declaredBody: "female" as const, heightCm: null };
  const account = { weightKg: 85, declaredBody: "male" as const, heightCm: 180 };
  it("is the account's, even when the draft was made before the sign-in", () => {
    expect(bodyDraft({ profile: defaults }, account)).toEqual(account);
  });
  it("is what the person typed once they changed it, and the draft without an account profile", () => {
    const typed = { ...defaults, weightKg: 62 };
    expect(bodyDraft({ profile: typed, profileEdited: true }, account)).toEqual(typed);
    expect(bodyDraft({ profile: defaults }, null)).toEqual(defaults);
  });
});

describe("visibility choices (PROF-01, PROF-02)", () => {
  it("has the five screens, each stored under its own server section", () => {
    expect(VISIBILITY_ITEMS.map((i) => i.section)).toEqual(["venues", "titles", "badges", "find", "presence"]);
    expect(isVisibilityKey("find")).toBe(true);
    expect(isVisibilityKey("records")).toBe(false);
  });
  it("offers the four audiences with the private one last and nothing chosen", () => {
    expect(CHOICE_ORDER).toEqual(["everyone", "friends", "crews", "me"]);
    expect(opensTo(undefined, "everyone")).toBe(false);
  });
  it("never offers Everyone for presence tonight: only crew mates ever see it", () => {
    expect(choicesFor("presence")).toEqual(["friends", "crews", "me"]);
    expect(choicesFor("badges")).toEqual(CHOICE_ORDER);
  });
  it("opens to a stranger only on Everyone", () => {
    expect(opensTo("everyone", "everyone")).toBe(true);
    expect(opensTo("friends", "everyone")).toBe(false);
    expect(opensTo("crews", "crews")).toBe(true);
  });
  it("lets the name be searched only on Everyone", () => {
    expect(findableFor("everyone")).toBe("search");
    expect(findableFor("crews")).toBeUndefined();
  });
});
