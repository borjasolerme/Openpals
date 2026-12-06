import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { SERVICE_LAUNCHD_LABEL, SERVICE_SYSTEMD_UNIT } from "./app-identity.mjs";
import { FORMER_LAUNCHD_LABEL, FORMER_SYSTEMD_UNIT } from "./former-names.mjs";

/** The desktop app serves its own page on the first of these that is free; each has its own page storage. */
export const DESKTOP_PORTS = Object.freeze([8799, 18799, 28799]);

const SERVICE_DEFAULT_PORT = 8799;

function serviceFiles(platform, home) {
  if (platform === "darwin") {
    return [SERVICE_LAUNCHD_LABEL, FORMER_LAUNCHD_LABEL].map((label) => path.join(home, "Library", "LaunchAgents", `${label}.plist`));
  }
  if (platform === "linux") return [SERVICE_SYSTEMD_UNIT, FORMER_SYSTEMD_UNIT].map((unit) => `/etc/systemd/system/${unit}.service`);
  return [];
}

/** The port a background server installed on this computer serves on; null when none is installed. */
export function installedServicePort(platform = process.platform, home = homedir(), read = (file) => readFileSync(file, "utf8")) {
  for (const file of serviceFiles(platform, home)) {
    let text;
    try {
      text = read(file);
    } catch {
      continue;
    }
    const port = /--port(?:<\/string>\s*<string>|[ =])(\d{2,5})/.exec(text)?.[1];
    return port ? Number(port) : SERVICE_DEFAULT_PORT;
  }
  return null;
}

/** macOS starts login items and launchd agents together, so the app could take an installed server's port before
 * the server binds it: the app never tries that port. */
export function desktopPorts(servicePort = installedServicePort()) {
  return DESKTOP_PORTS.filter((port) => port !== servicePort);
}
