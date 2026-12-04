import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { MAC_ASSET } from "../electron/app-update.mjs";
import { builderEnv, findArtifacts, notarizationPlan, notarytoolCredentials, releaseMac } from "./release-mac.mjs";

const ROOT = new URL("../", import.meta.url);
const API = { APPLE_API_KEY: "/keys/AuthKey_ABC.p8", APPLE_API_KEY_ID: "ABC123", APPLE_API_ISSUER: "issuer-uuid" };
const APPLE_ID = { APPLE_ID: "dev@example.test", APPLE_APP_SPECIFIC_PASSWORD: "abcd-efgh-ijkl-mnop", APPLE_TEAM_ID: "4FC2CMN88J" };
const APPS = [
  { arch: "arm64", path: "/repo/release/mac-arm64/Openpals.app" },
  { arch: "x64", path: "/repo/release/mac/Openpals.app" },
];
const DMGS = ["/repo/release/Openpals-1.0.0-arm64.dmg", "/repo/release/Openpals-1.0.0-x64.dmg"];

/** codesign, xcrun and ditto, faked; `team` is what codesign -dv reports ("" for an unsigned app). */
function tools({ team = "4FC2CMN88J", accepted = true, stapleFailures = 0 } = {}) {
  const calls = [];
  let stapleFailed = 0;
  const run = async (file, args) => {
    calls.push([path.basename(file), ...args]);
    if (file === "/usr/bin/codesign" && args[0] === "-dv") {
      if (!team) throw Object.assign(new Error("code object is not signed at all"), { stdout: "", stderr: "code object is not signed at all" });
      return { stdout: "", stderr: `Identifier=com.openpals.app\nTeamIdentifier=${team}\n` };
    }
    if (args[0] === "notarytool") return { stdout: `  id: 1\n  status: ${accepted ? "Accepted" : "Invalid"}\n`, stderr: "" };
    if (args[0] === "stapler" && args[1] === "staple" && stapleFailed < stapleFailures) {
      stapleFailed += 1;
      throw new Error("CloudKit query failed (68)");
    }
    return { stdout: "", stderr: "" };
  };
  return { run, calls };
}

async function release({ env = {}, argv = [], team, accepted, stapleFailures } = {}) {
  const { run, calls } = tools({ team, accepted, stapleFailures });
  const builds = [];
  const logs = [];
  const slept = [];
  const result = await releaseMac({
    argv, env, platform: "darwin", version: "1.0.0", run,
    build: async (args, builderEnvironment) => { builds.push({ args, env: builderEnvironment }); },
    artifacts: () => ({ apps: APPS, dmgs: DMGS }),
    removeFile: () => {}, exists: (file) => file === API.APPLE_API_KEY,
    sleep: async (ms) => { slept.push(ms); }, log: (line) => logs.push(line),
  });
  return { result, calls, builds, logs, slept, tools: calls.map(([tool, first, second]) => [tool, first, second].filter(Boolean).join(" ")) };
}

describe("notarization credentials", () => {
  it("prefer the App Store Connect API key, then an Apple ID, then a keychain profile", () => {
    const exists = () => true;
    expect(notarizationPlan({ ...API, ...APPLE_ID }, { exists })).toEqual({ notarize: true, mode: "api-key" });
    expect(notarizationPlan(APPLE_ID, { exists })).toEqual({ notarize: true, mode: "apple-id" });
    expect(notarizationPlan({ APPLE_KEYCHAIN_PROFILE: "openpals" }, { exists })).toEqual({ notarize: true, mode: "keychain-profile" });
  });

  it("are skipped, with the reason, when none are set", () => {
    const plan = notarizationPlan({ PATH: "/usr/bin", APPLE_API_KEY_ID: "  " });
    expect(plan.notarize).toBe(false);
    expect(plan.reason).toMatch(/no Apple credentials in the environment/);
  });

  it("refuse a half-filled set or an API key that is not a file, instead of skipping", () => {
    expect(notarizationPlan({ APPLE_API_KEY_ID: "ABC123" }).error).toMatch(/APPLE_API_KEY, APPLE_API_ISSUER not set/);
    expect(notarizationPlan({ APPLE_ID: "dev@example.test" }).error).toMatch(/APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID not set/);
    expect(notarizationPlan(API, { exists: () => false }).error).toMatch(/must be the path to the App Store Connect .p8 key file/);
  });

  it("reach electron-builder one set at a time, and not at all when skipped", () => {
    expect(builderEnv({ ...API, ...APPLE_ID, HOME: "/h" }, { mode: "api-key" })).toEqual({ ...API, HOME: "/h" });
    expect(builderEnv({ ...API, ...APPLE_ID }, { mode: "apple-id" })).toEqual(APPLE_ID);
    expect(builderEnv({ ...API, APPLE_KEYCHAIN_PROFILE: "p", HOME: "/h" }, { notarize: false })).toEqual({ HOME: "/h" });
    expect(notarytoolCredentials(API, { mode: "api-key" })).toEqual(["--key", API.APPLE_API_KEY, "--key-id", "ABC123", "--issuer", "issuer-uuid"]);
  });
});

describe("the macOS release script", () => {
  it("skips notarization without credentials, says so, and still finishes a build with the updater's zip", async () => {
    const { result, builds, logs, tools: ran } = await release({ env: { HOME: "/h", APPLE_KEYCHAIN: "/k" } });
    expect(result).toMatchObject({ notarized: false, signed: 2, zip: `/repo/release/${MAC_ASSET}` });
    expect(logs[0]).toMatch(/^Notarization skipped: no Apple credentials/);
    expect(logs.at(-1)).toBe("Build ready: signed but NOT notarized");
    expect(builds).toEqual([{ args: ["--mac", "--publish", "never"], env: { HOME: "/h" } }]);
    expect(ran.filter((tool) => /notarytool|stapler|spctl/.test(tool))).toEqual([]);
    expect(ran).toContain("ditto -c -k");
  });

  it("finishes an unsigned development build too", async () => {
    const { result, logs } = await release({ team: "" });
    expect(result).toMatchObject({ notarized: false, signed: 0 });
    expect(logs.at(-1)).toBe("Build ready: unsigned, NOT notarized");
  });

  it("refuses to make a release without credentials before building anything", async () => {
    const { run, calls } = tools();
    let built = false;
    await expect(releaseMac({
      argv: ["--require-notarization"], env: {}, platform: "darwin", version: "1.0.0", run,
      build: async () => { built = true; }, artifacts: () => ({ apps: APPS, dmgs: DMGS }), log: () => {},
    })).rejects.toThrow(/A release must be notarized/);
    expect([built, calls]).toEqual([false, []]);
  });

  it("notarizes, staples and verifies every app and disk image with the API key, then zips the stapled app", async () => {
    const { result, builds, tools: ran } = await release({ env: { ...API, ...APPLE_ID }, argv: ["--require-notarization", "--", "--arm64"] });
    expect(result.notarized).toBe(true);
    expect(builds[0].args).toEqual(["--mac", "--publish", "never", "--arm64"]);
    expect(builds[0].env).toEqual(API);
    expect(ran).toEqual([
      "codesign -dv --verbose=2", "codesign --verify --deep", "codesign -dv --verbose=2", "codesign --verify --deep",
      "xcrun notarytool submit", "xcrun notarytool submit",
      "xcrun stapler staple", "xcrun stapler staple", "xcrun stapler staple", "xcrun stapler staple",
      "xcrun stapler validate", "spctl --assess --type", "xcrun stapler validate", "spctl --assess --type",
      "xcrun stapler validate", "spctl --assess --type", "xcrun stapler validate", "spctl --assess --type",
      "ditto -c -k",
    ]);
  });

  it("stops when Apple does not accept a disk image, or when the app is not signed by a team", async () => {
    await expect(release({ env: API, accepted: false })).rejects.toThrow(/Apple did not accept Openpals-1.0.0-arm64.dmg/);
    await expect(release({ env: API, team: "not set" })).rejects.toThrow(/not signed by a Developer ID team/);
  });

  it("retries stapling while Apple's ticket is not out yet, then gives up", async () => {
    const { slept } = await release({ env: API, stapleFailures: 2 });
    expect(slept).toEqual([30_000, 30_000]);
    await expect(release({ env: API, stapleFailures: 6 })).rejects.toThrow(/Could not staple Openpals.app after 6 attempts/);
  });

  it("finds one app per arch and only this version's disk images", () => {
    const tree = {
      "/r": ["Openpals-1.0.0-arm64.dmg", "Openpals-0.9.0-arm64.dmg", "Openpals-1.0.0-x64.dmg.blockmap", "mac-arm64", "mac"],
      "/r/mac-arm64": ["Openpals.app"],
    };
    expect(findArtifacts({ dir: "/r", version: "1.0.0", readdir: (folder) => { if (!tree[folder]) throw new Error("ENOENT"); return tree[folder]; } }))
      .toEqual({ apps: [{ arch: "arm64", path: "/r/mac-arm64/Openpals.app" }], dmgs: ["/r/Openpals-1.0.0-arm64.dmg"] });
  });
});

describe("release configuration", () => {
  it("electron-builder.yml parses and leaves notarization to the environment", () => {
    const config = parse(readFileSync(new URL("electron-builder.yml", ROOT), "utf8"));
    expect(config.mac.notarize).toBe(true);
    expect(config.mac.hardenedRuntime).toBe(true);
    expect(config.publish).toBeUndefined();
  });

  it("package:mac never needs credentials and release:mac always does", () => {
    const { scripts } = JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8"));
    expect(scripts["package:mac"]).toMatch(/node scripts\/release-mac\.mjs$/);
    expect(scripts["release:mac"]).toMatch(/node scripts\/release-mac\.mjs --require-notarization$/);
  });

  it("the release workflow runs only for openpals-v* tags, never for a branch push, and drafts the updater's zip", () => {
    const text = readFileSync(new URL(".github/workflows/release-mac.yml", ROOT), "utf8");
    const workflow = parse(text);
    expect(Object.keys(workflow.on).sort()).toEqual(["push", "workflow_dispatch"]);
    expect(workflow.on.push).toEqual({ tags: ["openpals-v*"] });
    expect(workflow.permissions).toEqual({ contents: "read" });
    const steps = workflow.jobs.mac.steps.map((step) => step.run ?? "").join("\n");
    expect(steps).toContain("pnpm release:mac");
    expect(steps).toContain(`release/${MAC_ASSET}`);
    expect(steps).toContain("--draft");
    for (const secret of ["MAC_CERT_P12_BASE64", "MAC_CERT_PASSWORD", "APPLE_API_KEY_P8_BASE64", "APPLE_API_KEY_ID", "APPLE_API_ISSUER"]) {
      expect(text).toContain(`secrets.${secret}`);
      expect(readFileSync(new URL("docs/releasing-mac.md", ROOT), "utf8")).toContain(`\`${secret}\``);
    }
  });
});
