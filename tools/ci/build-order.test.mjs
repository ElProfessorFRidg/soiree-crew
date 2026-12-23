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

it("takes the pictures of a change without holding anything back", () => {
  const names = [...workflow.slice(workflow.indexOf("\njobs:\n")).matchAll(/\n {2}([\w-]+):\n/g)].map((match) => match[1]);
  expect(names).toContain("screens");
  for (const name of names) expect(needs(name), name).not.toContain("screens");
  expect(needs("screens")).toEqual(["version"]);
  expect(job("screens")).toMatch(/\n {4}continue-on-error: true\n/);
  // OTA or IPA: only a change that leaves the app alone has none.
  expect(job("screens")).toContain("if: needs.version.outputs.skip_ipa != 'true'");
});

it("adds the changed screens to the iOS ones, and a missing one fails nothing", () => {
  expect(needs("ios-screens")).toEqual(["version", "ios"]);
  const [, step] = /- name: Changed screens on iOS\n([\s\S]+?)\n {6}- /.exec(job("ios-screens"));
  expect(step).toContain("continue-on-error: true");
  // Between the usual screens (01 to 16) and the diagnostics (17 and 18), which keep their names.
  expect(step).toContain("n=19");
  // A route reaches the script as data, never as part of its code.
  expect(step.slice(step.indexOf("run: |"))).not.toContain("${{");
});
