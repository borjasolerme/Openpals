import { useEffect, useState } from "react";

/** True while this app's own update check has found a newer release, so the ways into Settings can show it. Always
 * false outside the desktop app and on a server's page, which have no updates bridge. */
export function useAppUpdateAvailable(): boolean {
  const bridge = typeof window === "undefined" ? undefined : window.ogb?.updates;
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!bridge) return;
    let alive = true, heard = false;
    const off = bridge.onState((next) => { heard = true; if (alive) setAvailable(next.state === "available"); });
    void bridge.state().then((next) => { if (alive && !heard) setAvailable(next.state === "available"); }).catch(() => {});
    return () => { alive = false; off(); };
  }, [bridge]);
  return available;
}
