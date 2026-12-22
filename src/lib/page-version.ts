import { useEffect, useRef } from "react";
import { pageHeld } from "./page-hold";

const CALM_AFTER_MS = 60_000;
const CHECK_AGAIN_MS = 5_000;
const UNSAVED_FIELD = ":is(input, textarea, select, [contenteditable]):focus:not([data-composer-input])";
const OPEN_LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"]';
const RELOADED_FOR = "openpals:reloaded-for";
const ENTRY_SCRIPT = /<script[^>]+src="(\/assets\/[^"]+\.js)"/u;

/** The app's main script named by a page's HTML; its file name changes with every build. */
export const entryScript = (html: string): string | null => ENTRY_SCRIPT.exec(html)?.[1] ?? null;

const runningScript = () => {
  const src = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute("src");
  return src?.startsWith("/assets/") ? src : null;
};

/** Notes a reload for this version; true when one was already made, as when a proxy keeps serving the old page. */
function reloadedFor(served: string): boolean {
  try {
    if (sessionStorage.getItem(RELOADED_FOR) === served) return true;
    sessionStorage.setItem(RELOADED_FOR, served);
    return false;
  } catch {
    return true;
  }
}

export interface PageWatch {
  /** Asks the server which version it serves; call it whenever the connection comes back. */
  check(): Promise<void>;
  stop(): void;
}

/** Reloads the page once the server serves another version, at a moment when nobody loses anything. */
export function watchPageVersion(reload: () => void = () => location.reload(), running = runningScript()): PageWatch {
  let usedAt = Date.now();
  let timer: ReturnType<typeof setInterval> | null = null;

  const used = () => { usedAt = Date.now(); };
  const calm = () => {
    if (pageHeld() || document.querySelector(OPEN_LAYER) || document.querySelector(UNSAVED_FIELD)) return false;
    return document.visibilityState === "hidden" || Date.now() - usedAt >= CALM_AFTER_MS;
  };
  const reloadWhenCalm = (served: string) => {
    if (!calm()) return;
    stop();
    if (reloadedFor(served)) return;
    reload();
  };
  const events = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const;
  for (const name of events) window.addEventListener(name, used, { passive: true, capture: true });

  const stop = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
    for (const name of events) window.removeEventListener(name, used, { capture: true });
  };

  return {
    stop,
    async check() {
      if (!running || timer !== null) return;
      const html = await fetch("/", { cache: "no-store" }).then((response) => (response.ok ? response.text() : "")).catch(() => "");
      const served = entryScript(html);
      if (served && served !== running && timer === null) timer = setInterval(() => reloadWhenCalm(served), CHECK_AGAIN_MS);
    },
  };
}

/** Keeps an open window on the version its server serves, asking each time the connection comes back. */
export function usePageVersion(connected: boolean): void {
  const watch = useRef<PageWatch | null>(null);
  useEffect(() => {
    watch.current = watchPageVersion();
    return () => watch.current?.stop();
  }, []);
  useEffect(() => {
    if (connected) void watch.current?.check();
  }, [connected]);
}
