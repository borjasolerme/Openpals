// Waits for the person to allow Openpals in System Settings. macOS tells an app nothing when that changes, so the two
// permissions are read, which never asks for them, until both are there.

/** macOS's Accessibility and Screen Recording, read without asking: the ones Openpals lacks. */
export function macPermissionsMissing(systemPreferences) {
  return [
    ...(systemPreferences.isTrustedAccessibilityClient(false) ? [] : ["accessibility"]),
    ...(systemPreferences.getMediaAccessStatus("screen") === "granted" ? [] : ["screen"]),
  ];
}

/**
 * `missing()`: the permissions lacking now. `changed()`: one was given. `granted()`: none is lacking. `begin()` watches
 * until then, or `forMs`; called again it starts that time over.
 */
export function createPermissionWatch({ missing, changed, granted, everyMs = 1_500, forMs = 15 * 60_000, now = Date.now }) {
  let timer = null, until = 0, last = "";
  const stop = () => { clearInterval(timer); timer = null; };
  const look = () => {
    const lacking = missing(), key = lacking.join();
    if (lacking.length === 0) { stop(); granted(); return; }
    if (key !== last) { last = key; changed(); }
    if (now() >= until) stop();
  };
  return {
    begin() {
      until = now() + forMs;
      last = missing().join();
      if (timer) return;
      timer = setInterval(look, everyMs);
      timer.unref?.();
    },
    stop,
  };
}
