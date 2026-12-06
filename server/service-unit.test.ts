import { describe, expect, it } from "vitest";

import {
  checkSentinelInstall, launchdPlist, sentinelCommand, sentinelLaunchdPlist, sentinelServicePlan, sentinelSystemdService, sentinelSystemdTimer,
  sentinelUnitCommand, serviceCommand, servicePlan, shippedSentinelCli, systemdUnit, unstableInstallWarning, type ServiceSpec,
} from "./service-unit.ts";

const spec: ServiceSpec = {
  node: "/usr/bin/node",
  script: "/usr/lib/node_modules/openpals/cli.js",
  serveArgs: ["--port", "8799", "--data-dir", "/home/openpals/.openpals", "--domain", "pal.example.com", "--no-pair"],
  dataDir: "/home/openpals/.openpals",
  user: "pal",
  home: "/home/openpals",
  bindsLowPorts: true,
  label: "agentada",
};

describe("service units", () => {
  it("runs the same serve command, with strip-types only for a checkout", () => {
    expect(serviceCommand(spec)).toEqual(["/usr/bin/node", "/usr/lib/node_modules/openpals/cli.js", "serve", ...spec.serveArgs]);
    expect(serviceCommand({ ...spec, script: "/srv/Openpals/server/openpals.ts" })[1]).toBe("--experimental-strip-types");
  });

  it("renders a systemd unit that restarts, runs as the user, and grants low ports only for --domain", () => {
    const unit = systemdUnit(spec);
    expect(unit).toContain("Description=Openpals (agentada)");
    expect(unit).toContain("User=pal");
    expect(unit).toContain("Environment=OPENPALS_DATA_DIR=/home/openpals/.openpals");
    expect(unit).toContain("ExecStart=/usr/bin/node /usr/lib/node_modules/openpals/cli.js serve --port 8799 --data-dir /home/openpals/.openpals --domain pal.example.com --no-pair");
    expect(unit).toContain("Restart=always");
    expect(unit).toContain("AmbientCapabilities=CAP_NET_BIND_SERVICE");
    expect(unit).toContain("WantedBy=multi-user.target");
    const local = systemdUnit({ ...spec, bindsLowPorts: false, serveArgs: ["--port", "8799", "--data-dir", "/home/openpals/.openpals"] });
    expect(local).not.toContain("CAP_NET_BIND_SERVICE");
    expect(systemdUnit({ ...spec, dataDir: "/home/openpals/My Data", serveArgs: ["--data-dir", "/home/openpals/My Data"] })).toContain('ExecStart=/usr/bin/node /usr/lib/node_modules/openpals/cli.js serve --data-dir "/home/openpals/My Data"');
  });

  it("renders a launchd agent that keeps the server alive and logs under the data dir", () => {
    const plist = launchdPlist({ ...spec, home: "/Users/openpals", dataDir: "/Users/openpals/.openpals" });
    expect(plist).toContain("<string>com.openpals.serve</string>");
    expect(plist).toContain("<string>/usr/bin/node</string>");
    expect(plist).toContain("<string>serve</string>");
    expect(plist).toContain("<string>pal.example.com</string>");
    expect(plist).toContain("<key>KeepAlive</key>");
    expect(plist).toContain("/Users/openpals/.openpals/logs/service.log");
    expect(launchdPlist({ ...spec, serveArgs: ["--label", "a & b <c>"] })).toContain("<string>a &amp; b &lt;c&gt;</string>");
  });

  it("refuses to point a service at an npx cache, and knows where each platform's file goes", () => {
    expect(unstableInstallWarning("/home/openpals/.npm/_npx/abc123/node_modules/openpals/cli.js")).toMatch(/from a permanent copy/);
    expect(unstableInstallWarning("/usr/lib/node_modules/openpals/cli.js")).toBeNull();
    const linux = servicePlan("linux", "/home/openpals/.openpals");
    expect(linux?.installed).toBe("/etc/systemd/system/openpals.service");
    expect(linux?.activate.join("\n")).toContain("systemctl enable --now openpals");
    const mac = servicePlan("darwin", "/Users/openpals/.openpals", "/Users/openpals");
    expect(mac?.installed).toBe("/Users/openpals/Library/LaunchAgents/com.openpals.serve.plist");
    expect(mac?.activate.join("\n")).toContain("launchctl bootstrap gui/$(id -u)");
    expect(servicePlan("win32", "C:\\x")).toBeNull();
  });

  it("renders Sentinel as a launchd agent on an interval, under its own label, logging outside the data dir", () => {
    const out = "/Users/openpals/Library/Application Support/openpals-sentinel";
    const sentinel = { node: "/usr/bin/node", script: "/usr/lib/node_modules/openpals/cli.js", dataDir: "/Users/openpals/.openpals", home: "/Users/openpals", out };
    expect(sentinelCommand(sentinel)).toEqual(["/usr/bin/node", "/usr/lib/node_modules/openpals/cli.js", "sentinel", "--once", "--data-dir", "/Users/openpals/.openpals", "--out", out]);
    expect(sentinelCommand({ ...sentinel, script: "/srv/Openpals/server/openpals.ts" })[1]).toBe("--experimental-strip-types");
    const plist = sentinelLaunchdPlist(sentinel);
    expect(plist).toContain("<string>com.openpals.sentinel</string>");
    expect(plist).toContain("<key>StartInterval</key>\n\t<integer>120</integer>");
    expect(plist).toContain("<string>sentinel</string>");
    expect(plist).not.toContain("KeepAlive");
    expect(plist).toContain(`<string>${out}/sentinel.log</string>`);
    expect(plist).not.toContain(".openpals/logs");
    const mac = sentinelServicePlan("darwin", out, "/Users/openpals");
    expect(mac?.files).toEqual([{ name: "com.openpals.sentinel.plist", installed: "/Users/openpals/Library/LaunchAgents/com.openpals.sentinel.plist" }]);
    // a path with a space is one argument in the printed commands
    expect(mac?.activate[0]).toBe("mkdir -p /Users/openpals/Library/LaunchAgents && cp '/Users/openpals/Library/Application Support/openpals-sentinel/com.openpals.sentinel.plist' /Users/openpals/Library/LaunchAgents/com.openpals.sentinel.plist");
    expect(mac?.deactivate[0]).toBe("launchctl bootout gui/$(id -u)/com.openpals.sentinel");
  });

  it("renders Sentinel as a systemd user timer, with no root", () => {
    const sentinel = { node: "/usr/bin/node", script: "/usr/lib/node_modules/openpals/cli.js", dataDir: "/home/openpals/My Data", home: "/home/openpals", out: "/home/openpals/.local/state/openpals-sentinel" };
    const unit = sentinelSystemdService(sentinel);
    expect(unit).toContain("Type=oneshot");
    expect(unit).toContain('ExecStart=/usr/bin/node /usr/lib/node_modules/openpals/cli.js sentinel --once --data-dir "/home/openpals/My Data" --out /home/openpals/.local/state/openpals-sentinel');
    expect(unit).not.toContain("User=");
    expect(sentinelSystemdTimer()).toContain("OnUnitActiveSec=120s");
    expect(sentinelSystemdTimer()).toContain("WantedBy=timers.target");
    const linux = sentinelServicePlan("linux", sentinel.out, "/home/openpals");
    expect(linux?.files.map((file) => file.installed)).toEqual(["/home/openpals/.config/systemd/user/openpals-sentinel.service", "/home/openpals/.config/systemd/user/openpals-sentinel.timer"]);
    expect(linux?.activate[0]).toContain("cp /home/openpals/.local/state/openpals-sentinel/openpals-sentinel.service");
    expect(linux?.activate.join("\n")).toContain("systemctl --user enable --now openpals-sentinel.timer");
    expect(linux?.activate.join("\n")).not.toContain("sudo");
    expect(sentinelServicePlan("win32", "C:\\x")).toBeNull();
  });

  it("finds the CLI the installed desktop app ships, and runs it as Node", () => {
    const app = "/Applications/Openpals.app/Contents";
    const present = new Set([`${app}/MacOS/Openpals`, `${app}/Resources/server/openpals.js`]);
    expect(shippedSentinelCli("darwin", "/Users/openpals", (path) => present.has(path))).toEqual({ node: `${app}/MacOS/Openpals`, script: `${app}/Resources/server/openpals.js` });
    const user = "/Users/openpals/Applications/Openpals.app/Contents";
    expect(shippedSentinelCli("darwin", "/Users/openpals", (path) => path.startsWith(user))?.script).toBe(`${user}/Resources/server/openpals.js`);
    expect(shippedSentinelCli("linux", "/home/openpals", (path) => path.startsWith("/opt/Openpals/"))).toEqual({ node: "/opt/Openpals/openpals", script: "/opt/Openpals/resources/server/openpals.js" });
    // an app with its script missing, or one released before Sentinel, is no CLI for it
    expect(shippedSentinelCli("darwin", "/Users/openpals", (path) => path.endsWith("MacOS/Openpals"))).toBeNull();
    expect(shippedSentinelCli("darwin", "/Users/openpals", (path) => present.has(path), () => false)).toBeNull();
    expect(shippedSentinelCli("win32", "C:\\Users\\pal", () => true)).toBeNull();

    const spec = { node: `${app}/MacOS/Openpals`, script: `${app}/Resources/server/openpals.js`, dataDir: "/Users/openpals/.openpals", home: "/Users/openpals", out: "/tmp/s", electronRunAsNode: true };
    expect(sentinelLaunchdPlist(spec)).toContain("<key>ELECTRON_RUN_AS_NODE</key>\n\t\t<string>1</string>");
    expect(sentinelSystemdService(spec)).toContain("Environment=ELECTRON_RUN_AS_NODE=1");
    expect(sentinelLaunchdPlist({ ...spec, electronRunAsNode: false })).not.toContain("ELECTRON_RUN_AS_NODE");
  });

  it("keeps every path one quoted value in the systemd unit, and refuses one no unit can hold", () => {
    const spec = { node: "/usr/bin/node", script: "/srv/openpals/cli.js", dataDir: "/home/openpals/100% $HOME\\", home: "/home/my pal", out: "/home/my pal/.local/state/openpals-sentinel" };
    const unit = sentinelSystemdService(spec);
    expect(unit).toContain('Environment="HOME=/home/my pal"');
    // % is no specifier, $ no variable, and the trailing backslash no continuation
    expect(unit).toContain('"/home/openpals/100%% $$HOME\\\\"');
    expect(sentinelUnitCommand(unit)).toEqual({ node: "/usr/bin/node", script: "/srv/openpals/cli.js" });
    expect(sentinelUnitCommand(sentinelSystemdService({ ...spec, script: "/srv/100% $x/cli.js" }))?.script).toBe("/srv/100% $x/cli.js");
    for (const bad of ["/home/openpals\n[Service]\nExecStartPre=/bin/true", "/home/openpals\r", "/home/\0pal"]) {
      expect(() => sentinelSystemdService({ ...spec, home: bad })).toThrow(/line break or NUL/);
      expect(() => sentinelLaunchdPlist({ ...spec, dataDir: bad })).toThrow(/line break or NUL/);
    }
  });

  it("reads back what an installed unit runs, and calls it stale when either path is gone", () => {
    const spec = { node: "/opt/node & co/bin/node", script: "/srv/openpals/cli.js", dataDir: "/home/openpals/My Data", home: "/home/openpals", out: "/home/openpals/.local/state/openpals-sentinel" };
    expect(sentinelUnitCommand(sentinelLaunchdPlist(spec))).toEqual({ node: "/opt/node & co/bin/node", script: "/srv/openpals/cli.js" });
    expect(sentinelUnitCommand(sentinelSystemdService(spec))).toEqual({ node: "/opt/node & co/bin/node", script: "/srv/openpals/cli.js" });
    expect(sentinelUnitCommand("[Service]\nType=oneshot\n")).toBeNull();

    const unit = "/home/openpals/.config/systemd/user/openpals-sentinel.service";
    const timer = "/home/openpals/.config/systemd/user/openpals-sentinel.timer";
    const files = new Map([[unit, sentinelSystemdService(spec)]]);
    const fs = (present: string[]) => ({ exists: (path: string) => files.has(path) || present.includes(path), read: (path: string) => files.get(path)! });
    expect(checkSentinelInstall("linux", "/home/openpals", fs([spec.node, spec.script, timer]))).toMatchObject({ status: "ok", unit });
    expect(checkSentinelInstall("linux", "/home/openpals", fs([spec.node, timer]))).toMatchObject({ status: "stale", missing: ["/srv/openpals/cli.js"] });
    // the service without its timer never runs
    expect(checkSentinelInstall("linux", "/home/openpals", fs([spec.node, spec.script]))).toMatchObject({ status: "stale", missing: [timer] });
    expect(checkSentinelInstall("darwin", "/Users/openpals", fs([]))).toEqual({ status: "not_installed", unit: "/Users/openpals/Library/LaunchAgents/com.openpals.sentinel.plist" });
    files.set(unit, "garbage");
    expect(checkSentinelInstall("linux", "/home/openpals", fs([]))).toEqual({ status: "unreadable", unit });
    expect(checkSentinelInstall("win32", "C:\\Users\\pal", fs([]))).toEqual({ status: "unsupported" });
  });
});
