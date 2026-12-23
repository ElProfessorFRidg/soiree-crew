import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  // Beside it, the pictures took the Macs the launch check was waiting for.
  expect(needs("ios-screens")).toContain("ios-launch");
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

it("does not call a merge ready when the IPA was built but never published", () => {
  expect(needs("build-gate")).toEqual(expect.arrayContaining(["release", "altstore"]));
  expect(job("build-gate")).toContain("built but not published");
});

it("uses no trigger that GitHub blocks in a public repository", () => {
  const folder = new URL("../../.github/workflows/", import.meta.url);
  for (const name of readdirSync(folder)) expect(readFileSync(new URL(name, folder), "utf8"), name).not.toMatch(/^\s*pull_request_target:/m);
});

it.skipIf(process.platform === "win32")("builds once more when Expo's module scan ran out of time, and only then", () => {
  const step = /- name: Build the app without signing\n[\s\S]*?run: \|\n([\s\S]*?)\n {6}- /.exec(job("ios"))[1].replace(/^ {10}/gm, "");
  const build = (...logs) => {
    const root = mkdtempSync(join(tmpdir(), "crew-build-"));
    try {
      mkdirSync(join(root, "App.xcworkspace"));
      logs.forEach((log, i) => writeFileSync(join(root, `log-${i + 1}`), log));
      // Prints the log of its turn, and fails when that log holds an error.
      writeFileSync(join(root, "xcodebuild"), '#!/bin/bash\necho x >> turns\nL=log-$(wc -l < turns | tr -d " ")\ncat "$L"\n! grep -q "error:" "$L"\n');
      chmodSync(join(root, "xcodebuild"), 0o755);
      let ok = true;
      try {
        execFileSync("bash", ["-e", "-c", step], { cwd: root, env: { ...process.env, PATH: `${root}:${process.env.PATH}` }, stdio: "pipe" });
      } catch {
        ok = false;
      }
      return { ok, turns: readFileSync(join(root, "turns"), "utf8").trim().split("\n").length };
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };
  const late = "error: Scanning for @ExpoModule classes didn't complete (see the warnings above)";
  expect(build("BUILD SUCCEEDED")).toEqual({ ok: true, turns: 1 });
  expect(build(late, "BUILD SUCCEEDED")).toEqual({ ok: true, turns: 2 });
  expect(build(late, late)).toEqual({ ok: false, turns: 2 });
  expect(build("AppDelegate.swift:43:17: error: method does not override")).toEqual({ ok: false, turns: 1 });
});
