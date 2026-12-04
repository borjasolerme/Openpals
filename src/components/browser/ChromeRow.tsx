// The tab strip and address bar above a bot's browser. The address bar follows pingdotgg/t3code@00cdceb1
// apps/web/src/components/preview/PreviewChromeRow.tsx, MIT License, Copyright (c) 2026 T3 Tools Inc. (full text in
// third_party/t3-code/LICENSE); modified: OpenMausBot's tabs, control pill and profile button.
import { AppWindow, ArrowLeft, ArrowRight, Globe, Hand, Loader2, Maximize, Minimize, Plus, RotateCw, Shrink, UserRound, X } from "lucide-react";
import { forwardRef, useState, type ReactNode } from "react";

import type { PreviewStreamControl } from "@/lib/browser-stream-client";
import type { BrowserTakeStatus } from "@/lib/browser-control";
import { t } from "@/lib/i18n";
import { IconButton } from "../ui/IconButton";

export interface BrowserTab {
  tabId: string;
  title: string;
  url: string;
  active: boolean;
}

export interface BrowserNav {
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
}

export type PillState = "connecting" | "watching" | "bot" | "yours" | "held" | "elsewhere" | "taking" | "waiting";

/** What the pill says: who has the browser now, from this viewer's side. */
export function controlPill(connected: boolean, control: PreviewStreamControl | null, takeStatus: BrowserTakeStatus): PillState {
  if (!connected || !control) return "connecting";
  if (takeStatus === "pending") return "taking";
  if (takeStatus === "slow") return "waiting";
  if (control.controller === "you") return "yours";
  // The person's hold, used from another view of theirs or not granted yet: they can hand it back from here.
  if (control.owned) return "held";
  if (control.controller === "another-viewer") return "elsewhere";
  return control.controller === "agent" ? "bot" : "watching";
}

const PILL_TEXT: Record<PillState, (bot: string) => string> = {
  connecting: () => "Connecting…",
  watching: () => "Watching",
  bot: (bot) => `${bot} has control`,
  yours: () => "You have control",
  held: (bot) => `${bot} is paused for you`,
  elsewhere: () => "Held on another device",
  taking: () => "Taking control…",
  waiting: (bot) => t("browser.control.waiting", { name: bot }),
};

export const ChromeRow = forwardRef<HTMLInputElement, {
  botName: string;
  tabs: BrowserTab[];
  nav: BrowserNav;
  connected: boolean;
  control: PreviewStreamControl | null;
  takeStatus: BrowserTakeStatus;
  /** What holding the browser means for the bot, while this view has control. */
  hint?: string;
  /** Toolbar commands are open while connected and the browser is not held on another device. */
  commandsReady: boolean;
  profileName: string;
  fullscreen: boolean;
  /** Maximized: the panel overlays the whole window, instead of its usual share of it. */
  maximized: boolean;
  menu: ReactNode;
  onCommand: (command: { type: "navigate"; url: string } | { type: "history"; delta: -1 | 1 } | { type: "reload" } | { type: "tabSelect"; tabId: string } | { type: "tabClose"; tabId: string } | { type: "tabNew" }) => void;
  onAddress: (text: string) => void;
  onTake: () => void;
  onHandBack: () => void;
  onFullscreen: () => void;
  onMaximize: () => void;
  onProfiles: () => void;
}>(function ChromeRow(props, addressRef) {
  const { botName, tabs, nav, connected, control, takeStatus, commandsReady } = props;
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const pill = controlPill(connected, control, takeStatus);
  const yours = pill === "yours";
  // Whenever the person holds the browser, from this view or another, the pill hands it back.
  const handsBack = yours || pill === "held";
  const shown = nav.url === "about:blank" ? "" : nav.url;
  return (
    <div className="shrink-0 border-b border-hairline/40">
      <div className="flex min-h-10 items-center gap-1 px-2 pt-1">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" role="tablist" aria-label="Browser tabs">
          {tabs.length ? tabs.map((tab) => (
            <div key={tab.tabId} className={`flex max-w-52 shrink-0 items-center gap-1 rounded-xl px-1 text-sm ${tab.active ? "bg-inset text-ink" : "text-ink-secondary"}`}>
              <Globe size={13} className="ml-1.5 shrink-0 opacity-60" aria-hidden="true" />
              <button role="tab" aria-selected={tab.active} className="truncate px-1 py-1.5 text-left disabled:cursor-default" disabled={!commandsReady} onClick={() => props.onCommand({ type: "tabSelect", tabId: tab.tabId })} title={tab.title || tab.url}>{tab.title || "New tab"}</button>
              <IconButton size="sm" label={`Close ${tab.title || "tab"}`} disabled={!commandsReady} onClick={() => props.onCommand({ type: "tabClose", tabId: tab.tabId })} icon={<X size={13} />} />
            </div>
          )) : <div className="flex items-center gap-2 rounded-xl bg-inset px-3 py-1.5 text-sm text-ink-secondary"><Globe size={13} aria-hidden="true" />New tab</div>}
          <IconButton className="shrink-0" disabled={!commandsReady} label="New tab" onClick={() => props.onCommand({ type: "tabNew" })} icon={<Plus size={16} />} />
        </div>
        <button
          type="button"
          aria-pressed={handsBack}
          aria-label={`${PILL_TEXT[pill](botName)}. ${t(handsBack ? "browser.control.handBack" : "browser.control.take")}`}
          aria-description={yours ? props.hint : undefined}
          title={yours && props.hint ? props.hint : t(handsBack ? "browser.control.handBack" : "browser.control.take")}
          disabled={!connected || pill === "elsewhere" || pill === "connecting" || pill === "taking" || pill === "waiting"}
          onClick={handsBack ? props.onHandBack : props.onTake}
          className={`flex max-w-56 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs disabled:cursor-default ${handsBack ? "border-accent-border bg-accent/15 text-accent-text" : "border-hairline text-ink-secondary hover:bg-fill hover:text-ink"}`}
          data-pill={pill}
        >
          {pill === "taking" || pill === "waiting" || pill === "connecting" ? <Loader2 size={12} className="shrink-0 animate-spin" aria-hidden="true" /> : <Hand size={12} className="shrink-0" aria-hidden="true" />}
          <span className="truncate">{PILL_TEXT[pill](botName)}</span>
          {pill === "bot" || pill === "watching" ? <span className="shrink-0 text-ink">· {t("browser.control.take")}</span> : handsBack ? <span className="shrink-0">· {t("browser.control.handBack")}</span> : null}
        </button>
        <IconButton title={props.maximized ? "Restore size" : "Maximize (fill the app window)"} label={props.maximized ? "Restore size" : "Maximize"} onClick={props.onMaximize} icon={props.maximized ? <Shrink size={15} /> : <AppWindow size={15} />} />
        <IconButton title={props.fullscreen ? "Exit full screen" : "Full screen (whole display)"} label={props.fullscreen ? "Exit full screen" : "Full screen"} onClick={props.onFullscreen} icon={props.fullscreen ? <Minimize size={15} /> : <Maximize size={15} />} />
        <IconButton className="bg-fill enabled:hover:bg-fill-strong" title={`Browser profile: ${props.profileName}`} label="Browser profiles" onClick={props.onProfiles} icon={<UserRound size={15} />} />
      </div>
      <form
        className="relative flex h-10 items-center gap-1 px-2"
        onSubmit={(event) => {
          event.preventDefault();
          props.onAddress(draft);
          (addressRef && typeof addressRef === "object" ? addressRef.current : null)?.blur();
        }}
      >
        <div className="flex shrink-0 items-center" role="group" aria-label="Navigation">
          <IconButton disabled={!commandsReady || !nav.canGoBack} label="Back" onClick={() => props.onCommand({ type: "history", delta: -1 })} icon={<ArrowLeft size={16} />} />
          <IconButton disabled={!commandsReady || !nav.canGoForward} label="Forward" onClick={() => props.onCommand({ type: "history", delta: 1 })} icon={<ArrowRight size={16} />} />
          <IconButton disabled={!commandsReady} label={nav.loading ? "Loading, reload page" : "Reload page"} title="Reload" onClick={() => props.onCommand({ type: "reload" })}
            icon={nav.loading ? <Loader2 size={16} className="animate-spin" /> : <RotateCw size={16} />} />
        </div>
        <input
          ref={addressRef}
          aria-label="Browser address"
          readOnly={!commandsReady}
          value={editing ? draft : shown}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => {
            setDraft(shown);
            setEditing(true);
            if (commandsReady) queueMicrotask(() => event.target.select());
          }}
          onBlur={() => setEditing(false)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            setDraft(shown);
            event.currentTarget.blur();
          }}
          placeholder={connected ? "Search or enter address" : "Connecting…"}
          spellCheck={false}
          className="mx-1 min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1.5 text-center text-sm outline-none placeholder:text-ink-secondary focus:bg-inset focus:text-left"
        />
        {props.menu}
        <div aria-hidden="true" data-loading={nav.loading} className={`pointer-events-none absolute bottom-0 left-0 h-0.5 bg-accent transition-[width,opacity] duration-500 ${nav.loading ? "w-2/3 opacity-100" : "w-full opacity-0"}`} />
      </form>
    </div>
  );
});
