import { describe, expect, it } from "vitest";
import { createRelease, releaseTargets } from "./github-release.mjs";

const refused = () => Object.assign(new Error("Command failed: gh release create"), { stderr: "HTTP 403: Resource not accessible by integration (https://api.github.com/repos/o/r/releases)" });
const broken = (code, host = "api") => Object.assign(new Error("Command failed: gh release create"), { stderr: `HTTP ${code}: something (https://${host}.github.com/repos/o/r/releases)` });

/** A GitHub that answers each `release create` with the next of `answers`, and lists `left` in between. */
function github(answers, left = []) {
  const calls = [];
  const gh = (command) => {
    if (command[0] === "api") {
      if (command.includes("DELETE")) return void calls.push(`delete ${command.at(-1).split("/").at(-1)}`);
      return JSON.stringify(left);
    }
    calls.push(command.at(-1));
    const answer = answers.shift();
    if (answer) throw answer;
    return "";
  };
  return { calls, gh };
}
const release = (extra) => ({ tag: "v0.2.5+build.9", args: ["--prerelease"], targets: ["merge", "head", "base"], sleep: () => {}, log: () => {}, ...extra });

describe("where the tag of a build may go", () => {
  it("takes the built commit, then the branch's own, then main below it", () => {
    expect(releaseTargets("merge base head\n")).toEqual(["merge", "head", "base"]);
    expect(releaseTargets("squash before")).toEqual(["squash", "before"]);
    expect(releaseTargets("root")).toEqual(["root"]);
  });
});

describe("creating the release", () => {
  it("goes to the built commit when GitHub accepts it", () => {
    const { calls, gh } = github([]);
    expect(createRelease(release({ gh }))).toBe("merge");
    expect(calls).toEqual(["merge"]);
  });

  it("survives a push made during the build", () => {
    const { calls, gh } = github([refused(), refused()]);
    expect(createRelease(release({ gh }))).toBe("base");
    expect(calls).toEqual(["merge", "head", "base"]);
  });

  it("says so when no commit is accepted", () => {
    expect(() => createRelease(release({ gh: github([refused(), refused(), refused()]).gh }))).toThrow("latest commit");
  });

  it("tries again after a cut, and clears the draft it left half filled", () => {
    const { calls, gh } = github([broken(422, "uploads")], [{ id: 7, tag_name: "v0.2.5+build.9", draft: true, assets: [] }, { id: 8, tag_name: "v0.2.4+build.8", draft: true, assets: [] }]);
    expect(createRelease(release({ gh, files: ["a.ipa"] }))).toBe("merge");
    expect(calls).toEqual(["merge", "delete 7", "merge"]);
  });

  it("does not publish twice when only the answer was lost", () => {
    const { calls, gh } = github([broken(502)], [{ id: 7, tag_name: "v0.2.5+build.9", draft: false, assets: [{}] }]);
    expect(createRelease(release({ gh, files: ["a.ipa"] }))).toBe("merge");
    expect(calls).toEqual(["merge"]);
  });

  it("gives up at once on a real mistake, and after four tries on a long cut", () => {
    const wrong = github([broken(422)]);
    expect(() => createRelease(release({ gh: wrong.gh }))).toThrow();
    expect(wrong.calls).toHaveLength(1);
    const down = github([broken(503), broken(503), broken(503), broken(503)]);
    expect(() => createRelease(release({ gh: down.gh }))).toThrow();
    expect(down.calls).toHaveLength(4);
  });
});
