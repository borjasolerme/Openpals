// The unattended update check: shortly after launch, then every few hours, while the person leaves it on. It only
// asks GitHub; downloading and installing stay behind the person's own Update and restart.

export const FIRST_CHECK_DELAY_MS = 2 * 60_000;
export const CHECK_INTERVAL_MS = 6 * 60 * 60_000;
export const MAX_CHECK_DELAY_MS = 24 * 60 * 60_000;

const COMMIT = /^[0-9a-f]{7,40}$/;
const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);

/** The saved record: on unless turned off, when the last unattended check ran, how many failed in a row, and the
 * release commit the person was last told about. */
export function parseScheduleRecord(raw) {
  const record = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    enabled: record.enabled !== false,
    lastCheckAt: count(record.lastCheckAt),
    failures: Math.min(count(record.failures), 16),
    notified: typeof record.notified === "string" && COMMIT.test(record.notified) ? record.notified : "",
  };
}

/** The wait after a check: the interval, doubled for each failure in a row, never past a day. Failures only lengthen
 * it, so no two checks are ever closer than the interval. */
export function delayAfter(failures, interval = CHECK_INTERVAL_MS) {
  return Math.max(interval, Math.min(interval * 2 ** failures, MAX_CHECK_DELAY_MS));
}

/**
 * `available`: false in a development run or on a platform without a release to install; then nothing is scheduled.
 * `updater.backgroundCheck()` resolves `{ outcome: "checked" | "failed" | "skipped", state }`.
 * `notify(state)` runs once per release commit.
 */
export function createUpdateSchedule({
  available,
  updater,
  read,
  write,
  notify,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  firstDelay = FIRST_CHECK_DELAY_MS,
  interval = CHECK_INTERVAL_MS,
  log = () => {},
}) {
  let record = null;
  let timer = null;
  let started = false;
  let running = false;

  const current = () => {
    if (record) return record;
    let raw = null;
    try { raw = read(); } catch {}
    return (record = parseScheduleRecord(raw));
  };
  const save = (patch) => {
    record = { ...current(), ...patch };
    try { write(record); } catch (error) { log(`could not save the update check record: ${error.message}`); }
  };
  const disarm = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  function arm() {
    disarm();
    if (!available || !started || !current().enabled || running) return;
    const { lastCheckAt, failures } = current();
    const longest = delayAfter(failures, interval);
    const due = lastCheckAt ? lastCheckAt + longest - now() : 0;
    timer = setTimer(() => void run(), Math.min(longest, Math.max(firstDelay, due)));
    timer?.unref?.();
  }

  async function run() {
    timer = null;
    if (!available || !started || !current().enabled || running) return;
    running = true;
    try {
      const { outcome, state } = await updater.backgroundCheck();
      if (outcome === "failed") save({ lastCheckAt: now(), failures: current().failures + 1 });
      if (outcome !== "checked") return;
      save({ lastCheckAt: now(), failures: 0 });
      const commit = state?.state === "available" ? state.latest?.commit ?? "" : "";
      if (!commit || commit === current().notified || !current().enabled) return;
      save({ notified: commit });
      try { notify(state); } catch (error) { log(`could not show the update notice: ${error.message}`); }
    } catch (error) {
      log(`background update check failed: ${error.message}`);
      save({ lastCheckAt: now(), failures: current().failures + 1 });
    } finally {
      running = false;
      arm();
    }
  }

  return {
    start() { started = true; arm(); },
    stop() { started = false; disarm(); },
    /** After the computer wakes: timers do not count sleep, so work out the wait again from the saved time. */
    poke() { arm(); },
    state: () => ({ available: Boolean(available), on: current().enabled }),
    setEnabled(on) {
      if (!available) return;
      save({ enabled: on === true });
      arm();
    },
  };
}

/** Settings' switch, on this computer's own page (`guard`). */
export function installUpdateScheduleIpc({ ipcMain, guard, schedule }) {
  ipcMain.handle("updates:background", guard("updates:background", () => schedule.state()));
  ipcMain.handle("updates:set-background", guard("updates:set-background", (_event, on) => {
    schedule.setEnabled(on === true);
    return schedule.state();
  }));
}

let shownNotice = null;

/** One quiet system notification; clicking it runs `open`. Electron drops a notification's click handler once the
 * object is garbage collected, so the last one is kept. */
export function showUpdateNotice({ Notification, title, body, open }) {
  if (!Notification?.isSupported?.()) return false;
  shownNotice?.close?.();
  shownNotice = new Notification({ title, body, silent: true });
  shownNotice.on("click", () => open());
  shownNotice.show();
  return true;
}
