// Packages the macOS app with electron-builder, notarizes and staples it when Apple credentials are in the
// environment, verifies what Gatekeeper will see, and zips the arm64 app as the asset Check for updates downloads.
//
//   node scripts/release-mac.mjs                          a build: notarized when credentials are set, never failing
//                                                          for lack of them
//   node scripts/release-mac.mjs --require-notarization   a release: stops unless every app and disk image is
//                                                          signed, notarized, stapled and accepted by Gatekeeper
//   node scripts/release-mac.mjs -- --arm64               anything after -- goes to electron-builder
import { execFile as nodeExecFile, spawn as nodeSpawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { MAC_ASSET } from "../electron/app-update.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const RELEASE_DIR = path.join(ROOT, "release");
/** electron-builder's output folder for each macOS arch (app-builder-lib 26.15). */
const APP_DIRS = Object.freeze({ arm64: "mac-arm64", x64: "mac" });

const API_KEY = ["APPLE_API_KEY", "APPLE_API_KEY_ID", "APPLE_API_ISSUER"];
const APPLE_ID = ["APPLE_ID", "APPLE_APP_SPECIFIC_PASSWORD", "APPLE_TEAM_ID"];
export const CREDENTIAL_HELP = "set APPLE_API_KEY (path to the .p8), APPLE_API_KEY_ID and APPLE_API_ISSUER, "
  + "or APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD and APPLE_TEAM_ID (see docs/releasing-mac.md)";

const present = (env, name) => typeof env[name] === "string" && env[name].trim() !== "";

/**
 * Which Apple credentials notarize this build. An App Store Connect API key wins over an Apple ID when both are set;
 * a set that is only partly filled in is an error, never a silent skip.
 */
export function notarizationPlan(env, { exists = fs.existsSync } = {}) {
  const sets = [["api-key", API_KEY], ["apple-id", APPLE_ID]].map(([mode, names]) => ({
    mode, names, missing: names.filter((name) => !present(env, name)),
  }));
  const complete = sets.find((set) => set.missing.length === 0);
  if (complete?.mode === "api-key" && !exists(env.APPLE_API_KEY)) {
    return { notarize: false, error: `APPLE_API_KEY must be the path to the App Store Connect .p8 key file; ${env.APPLE_API_KEY} does not exist` };
  }
  if (complete) return { notarize: true, mode: complete.mode };
  if (present(env, "APPLE_KEYCHAIN_PROFILE")) return { notarize: true, mode: "keychain-profile" };
  const partial = sets.find((set) => set.missing.length < set.names.length);
  if (partial) return { notarize: false, error: `Notarization credentials are incomplete: ${partial.missing.join(", ")} not set` };
  return { notarize: false, reason: `no Apple credentials in the environment (${CREDENTIAL_HELP})` };
}

/** The environment electron-builder runs with: only the chosen credentials (it would prefer an Apple ID over an API
 * key), and none at all when notarization is skipped, which is how electron-builder knows to skip it. */
export function builderEnv(env, plan) {
  const next = { ...env };
  const keep = plan.mode === "api-key" ? API_KEY : plan.mode === "apple-id" ? APPLE_ID : [];
  for (const name of [...API_KEY, ...APPLE_ID]) if (!keep.includes(name)) delete next[name];
  if (plan.mode !== "keychain-profile") {
    delete next.APPLE_KEYCHAIN_PROFILE;
    delete next.APPLE_KEYCHAIN;
  }
  return next;
}

/** notarytool's credential arguments for the chosen set. Apple ID mode puts the app-specific password in argv, as
 * @electron/notarize does; the API key mode carries only a file path. */
export function notarytoolCredentials(env, plan) {
  switch (plan.mode) {
    case "api-key": return ["--key", env.APPLE_API_KEY, "--key-id", env.APPLE_API_KEY_ID, "--issuer", env.APPLE_API_ISSUER];
    case "apple-id": return ["--apple-id", env.APPLE_ID, "--password", env.APPLE_APP_SPECIFIC_PASSWORD, "--team-id", env.APPLE_TEAM_ID];
    case "keychain-profile": return ["--keychain-profile", env.APPLE_KEYCHAIN_PROFILE, ...(present(env, "APPLE_KEYCHAIN") ? ["--keychain", env.APPLE_KEYCHAIN] : [])];
    default: throw new Error("No notarization credentials");
  }
}

function parseArgs(argv) {
  const split = argv.indexOf("--");
  const own = split < 0 ? argv : argv.slice(0, split);
  const unknown = own.filter((arg) => arg !== "--require-notarization");
  if (unknown.length) throw new Error(`Unknown option ${unknown[0]}; pass electron-builder options after --`);
  return { requireNotarization: own.includes("--require-notarization"), builderArgs: split < 0 ? [] : argv.slice(split + 1) };
}

function defaultRun(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    nodeExecFile(file, args, { maxBuffer: 16 * 1024 * 1024, ...options }, (error, stdout, stderr) => {
      if (error) reject(Object.assign(error, { stdout: String(stdout ?? ""), stderr: String(stderr ?? "") }));
      else resolve({ stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
    });
  });
}

function defaultBuild(args, env) {
  return new Promise((resolve, reject) => {
    const child = nodeSpawn(process.platform === "win32" ? "pnpm.cmd" : "pnpm", ["exec", "electron-builder", ...args],
      { cwd: ROOT, env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code, signal) => (code === 0 ? resolve() : reject(new Error(`electron-builder exited with ${signal ?? code}`))));
  });
}

/** The .app and .dmg files this build made: one app per arch folder, and the disk images of this version. */
export function findArtifacts({ dir = RELEASE_DIR, version, readdir = (folder) => fs.readdirSync(folder) }) {
  const list = (folder) => { try { return readdir(folder); } catch { return []; } };
  const apps = Object.entries(APP_DIRS).flatMap(([arch, folder]) =>
    list(path.join(dir, folder)).filter((name) => name.endsWith(".app")).map((name) => ({ arch, path: path.join(dir, folder, name) })));
  const dmgs = list(dir).filter((name) => name.endsWith(".dmg") && name.includes(`-${version}-`)).map((name) => path.join(dir, name));
  return { apps, dmgs };
}

const teamOf = (text) => /^TeamIdentifier=(.+)$/m.exec(text)?.[1]?.trim() ?? "";

/**
 * The whole release. Every external tool goes through `run` (argv only, never a shell) and `build`, so a test can
 * drive it without Xcode or credentials.
 */
export async function releaseMac({
  argv = [],
  env = process.env,
  platform = process.platform,
  version,
  run = defaultRun,
  build = defaultBuild,
  artifacts = () => findArtifacts({ version }),
  removeFile = (file) => fs.rmSync(file, { force: true }),
  exists = fs.existsSync,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = (line) => console.log(`[release-mac] ${line}`),
}) {
  if (platform !== "darwin") throw new Error("The macOS release builds only on macOS");
  const { requireNotarization, builderArgs } = parseArgs(argv);
  const plan = notarizationPlan(env, { exists });
  if (plan.error) throw new Error(plan.error);
  if (!plan.notarize && requireNotarization) throw new Error(`A release must be notarized, but there are ${plan.reason}`);
  log(plan.notarize
    ? `Notarizing with ${plan.mode === "api-key" ? "the App Store Connect API key" : plan.mode === "apple-id" ? "the Apple ID" : "the keychain profile"}`
    : `Notarization skipped: ${plan.reason}. This build opens only after a Gatekeeper warning.`);

  await build(["--mac", "--publish", "never", ...builderArgs], builderEnv(env, plan));

  const { apps, dmgs } = artifacts();
  if (apps.length === 0) throw new Error("electron-builder made no .app in release/");
  let signed = 0;
  for (const app of apps) {
    const details = await run("/usr/bin/codesign", ["-dv", "--verbose=2", app.path]).catch((error) => error);
    const team = teamOf(`${details.stdout ?? ""}\n${details.stderr ?? ""}`);
    if (!team || team === "not set") {
      if (plan.notarize) throw new Error(`${app.path} is not signed by a Developer ID team, so it cannot be notarized`);
      log(`${path.basename(app.path)} (${app.arch}) is not signed; skipping the signature checks`);
      continue;
    }
    signed += 1;
    await run("/usr/bin/codesign", ["--verify", "--deep", "--strict", app.path]);
    log(`${app.arch}: signature verifies (team ${team})`);
  }

  if (plan.notarize) {
    const credentials = notarytoolCredentials(env, plan);
    for (const dmg of dmgs) {
      log(`notarizing ${path.basename(dmg)}`);
      const { stdout } = await run("/usr/bin/xcrun", ["notarytool", "submit", dmg, "--wait", ...credentials]);
      if (!/status: Accepted/.test(stdout)) throw new Error(`Apple did not accept ${path.basename(dmg)}:\n${stdout.trim()}`);
    }
    for (const file of [...apps.map((app) => app.path), ...dmgs]) await stapleWithRetry(run, file, { sleep, log });
    for (const app of apps) {
      await run("/usr/bin/xcrun", ["stapler", "validate", app.path]);
      await run("/usr/sbin/spctl", ["--assess", "--type", "execute", "--verbose=2", app.path]);
    }
    for (const dmg of dmgs) {
      await run("/usr/bin/xcrun", ["stapler", "validate", dmg]);
      await run("/usr/sbin/spctl", ["--assess", "--type", "open", "--context", "context:primary-signature", "--verbose=2", dmg]);
    }
    log(`Gatekeeper accepts ${apps.length} app(s) and ${dmgs.length} disk image(s); each carries its stapled ticket`);
  }

  const arm64 = apps.find((app) => app.arch === "arm64");
  let zip = null;
  if (arm64) {
    zip = path.join(path.dirname(path.dirname(arm64.path)), MAC_ASSET);
    removeFile(zip);
    await run("/usr/bin/ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", arm64.path, zip]);
    log(`wrote ${path.relative(ROOT, zip)} from the ${plan.notarize ? "stapled" : "unnotarized"} arm64 app`);
  }
  log(plan.notarize ? "Release ready: signed, notarized and stapled"
    : signed ? "Build ready: signed but NOT notarized" : "Build ready: unsigned, NOT notarized");
  return { notarized: plan.notarize, signed, apps: apps.map((app) => app.path), dmgs, zip };
}

/** stapler fetches the ticket from Apple's CDN, which can lag notarytool's Accepted verdict or drop the connection
 * (stapler errors 65 and 68). */
async function stapleWithRetry(run, file, { sleep, log, attempts = 6, waitMs = 30_000 }) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await run("/usr/bin/xcrun", ["stapler", "staple", file]);
      return;
    } catch (error) {
      if (attempt >= attempts) throw new Error(`Could not staple ${path.basename(file)} after ${attempts} attempts: ${error.message}`);
      log(`stapling ${path.basename(file)} failed (attempt ${attempt} of ${attempts}); trying again in ${waitMs / 1000} s`);
      await sleep(waitMs);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  releaseMac({ argv: process.argv.slice(2), version }).catch((error) => {
    console.error(`[release-mac] ${error.message}`);
    process.exitCode = 1;
  });
}
