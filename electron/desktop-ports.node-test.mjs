import assert from "node:assert/strict";
import test from "node:test";

import { DESKTOP_PORTS, desktopPorts, installedServicePort } from "./desktop-ports.mjs";
import { FORMER_LAUNCHD_LABEL } from "./former-names.mjs";

const plist = (port) => [
  "<key>ProgramArguments</key>", "<array>", "\t\t<string>/usr/local/bin/openpals</string>", "\t\t<string>serve</string>",
  ...(port ? ["\t\t<string>--port</string>", `\t\t<string>${port}</string>`] : []), "</array>",
].join("\n");
const only = (files) => (file) => {
  if (file in files) return files[file];
  throw new Error("ENOENT");
};

test("with no background server installed the app tries every port", () => {
  assert.equal(installedServicePort("darwin", "/Users/ada", only({})), null);
  assert.deepEqual(desktopPorts(null), [...DESKTOP_PORTS]);
});

test("the app never tries the port a launchd server on this Mac serves on", () => {
  const file = "/Users/ada/Library/LaunchAgents/com.openpals.serve.plist";
  assert.equal(installedServicePort("darwin", "/Users/ada", only({ [file]: plist(8799) })), 8799);
  assert.deepEqual(desktopPorts(8799), [18799, 28799]);
  assert.equal(installedServicePort("darwin", "/Users/ada", only({ [file]: plist(18799) })), 18799);
  assert.deepEqual(desktopPorts(18799), [8799, 28799]);
});

test("a server installed without a port serves on the default one", () => {
  const file = "/Users/ada/Library/LaunchAgents/com.openpals.serve.plist";
  assert.equal(installedServicePort("darwin", "/Users/ada", only({ [file]: plist(null) })), 8799);
});

test("a server installed before the rename counts", () => {
  const file = `/Users/ada/Library/LaunchAgents/${FORMER_LAUNCHD_LABEL}.plist`;
  assert.equal(installedServicePort("darwin", "/Users/ada", only({ [file]: plist(8799) })), 8799);
});

test("a systemd unit names its port on the command line", () => {
  const unit = "[Service]\nExecStart=/usr/bin/node server/openpals.ts serve --port 9100 --no-pair\n";
  assert.equal(installedServicePort("linux", "/home/ada", only({ "/etc/systemd/system/openpals.service": unit })), 9100);
});

test("Windows has no installed server to step around", () => {
  assert.equal(installedServicePort("win32", "C:\\Users\\ada", only({})), null);
});
