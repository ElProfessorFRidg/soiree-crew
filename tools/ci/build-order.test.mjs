import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const workflow = readFileSync(new URL("../../.github/workflows/build.yml", import.meta.url), "utf8");
const job = (name) => {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  expect(start, `job ${name}`).toBeGreaterThan(-1);
  const rest = workflow.slice(start + 1);
  const end = rest.slice(1).search(/\n {2}[\w-]+:\n/);
  return end < 0 ? rest : rest.slice(0, end + 1);
};
const needs = (name) => /\n {4}needs: (.+)/.exec(job(name))?.[1].replace(/[[\]]/g, "").split(",").map((n) => n.trim()) ?? [];

it("releases the IPA after the launch check, without waiting for the screenshots", () => {
  expect(needs("release")).toContain("ios-launch");
  expect(job("release")).toContain("needs.ios-launch.result == 'success'");
  for (const name of ["release", "ios-launch", "altstore"]) expect(needs(name)).not.toContain("ios-screens");
  expect(job("ios-launch")).not.toContain("name: Screens on iOS");
});

it("still blocks the merge when the screenshots or the diagnostics fail", () => {
  expect(needs("build-gate")).toContain("ios-screens");
  expect(job("build-gate")).toContain('"$SCREENS" == success');
});

it("gives the store the screenshots of the run once they exist", () => {
  expect(needs("altstore-screens")).toEqual(expect.arrayContaining(["release", "ios-screens"]));
  expect(job("altstore-screens")).toContain("screenshots: true");
  expect(job("ios-screens")).toContain("name: ios-launch${{");
  expect(job("ios-launch")).toContain("name: ios-launch-check${{");
});
