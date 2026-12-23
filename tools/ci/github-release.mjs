// Creates a GitHub release from a workflow, past the two things that made it fail at random.
//
// 1. The workflow's token may not touch workflow files. GitHub applies that to tags too: it answers
//    403 "Resource not accessible by integration" for a tag on a commit that changes a file of
//    .github/workflows, unless that commit is still the tip of a branch or of the PR's merge ref. So a
//    push made while the build runs is enough to lose the release at the very end.
// 2. GitHub answers 5xx now and then, and the build behind the release takes half an hour.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/**
 * Where the tag may go, best first: the commit that was built, then on a pull request the branch's own
 * commit, then the commit of main below it. All of them are inside what was built, never ahead of it:
 * plan-ota.mjs compares the tag with the next change, so it can only see too much, never too little.
 */
export function releaseTargets(revision) {
  const [built, first, second] = revision.trim().split(/\s+/);
  return [built, second, first].filter(Boolean);
}

const REFUSED = /Resource not accessible by integration/i;
// A 422 while a file goes up is what is left of a cut upload: the name is taken by its first half.
const PASSING = /HTTP (?:408|429|5\d\d)|HTTP 422[^\n]*uploads\.github\.com|ECONNRESET|ETIMEDOUT|connection reset|TLS handshake timeout|unexpected EOF|i\/o timeout/i;

export function createRelease({ tag, args, files = [], targets, gh, sleep = pause, log = console.log }) {
  for (const target of targets) {
    for (let attempt = 1; ; attempt++) {
      try {
        gh(["release", "create", tag, ...files, ...args, "--target", target]);
        return target;
      } catch (error) {
        const said = `${error.stderr ?? ""}\n${error.message}`;
        if (REFUSED.test(said)) {
          log(`GitHub refuses a tag on ${target}: a newer push replaced it. Trying the commit below.`);
          break;
        }
        if (attempt === 4 || !PASSING.test(said)) throw error;
        log(`GitHub did not answer (attempt ${attempt} of 4). Trying again.`);
        sleep(5_000 * 3 ** (attempt - 1));
        if (settle(tag, files.length, gh)) return target;
      }
    }
  }
  throw new Error(`GitHub refuses to tag ${tag} on any commit of this build. Run the workflow again on the latest commit.`);
}

/** After a cut: true when the release went out in full all the same. A draft left half filled is removed. */
function settle(tag, files, gh) {
  const left = JSON.parse(gh(["api", "repos/{owner}/{repo}/releases?per_page=30"])).filter((release) => release.tag_name === tag);
  if (left.some((release) => !release.draft && release.assets.length === files)) return true;
  for (const release of left) if (release.draft) gh(["api", "--method", "DELETE", `repos/{owner}/{repo}/releases/${release.id}`]);
  return false;
}

function pause(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function publish(tag, args, files = []) {
  const targets = releaseTargets(execFileSync("git", ["rev-list", "--parents", "-n", "1", "HEAD"], { encoding: "utf8" }));
  const gh = (command) => {
    try {
      return execFileSync("gh", command, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
    } catch (error) {
      process.stderr.write(error.stderr ?? "");
      throw error;
    }
  };
  const target = createRelease({ tag, args, files, targets, gh });
  console.log(`Published ${tag} on ${target}`);
}

// node tools/ci/github-release.mjs <tag> [gh release create options]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) publish(process.argv[2], process.argv.slice(3));
