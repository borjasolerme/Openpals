import { Monitor } from "lucide-react";
import { useStore } from "@/state/store";
import type { Message } from "@/state/store-types";
import { rememberComputerPanelOpen } from "@/lib/computer-panel-focus";
import { writeComputerPanelView } from "@/lib/computer-panel-view";
import { liveScreenPlace, type EffectivePlace } from "@/lib/work-place";
import { COMPACT_BUBBLE } from "@/lib/compact-chip";
import { t } from "@/lib/i18n";
import { Button } from "./ui/Button";

/** A "Watch" pill in the chat header while a running tool call is using the bot's screen and the Screen panel is
 * closed, so the person can see what the bot is doing without hunting for the monitor button. It opens the panel on
 * the tab that shows that tool (Browser or Screen), not the tab last viewed. */
export function WatchScreenButton({ botId, messages, liveTools, place }: { botId: string; messages: readonly Message[]; liveTools: ReadonlySet<string>; place: EffectivePlace }) {
  const { state, dispatch } = useStore();
  const screen = state.computerOpen ? null : liveScreenPlace(messages, liveTools, place);
  if (!screen) return null;
  return (
    <Button
      data-testid="watch-screen"
      onClick={(event) => { writeComputerPanelView(botId, screen === "browser" ? "browser" : "computer"); rememberComputerPanelOpen({ botId, opener: event.currentTarget, tabs: event.detail === 0 }); dispatch({ type: "toggleComputer", open: true }); }}
      className={COMPACT_BUBBLE}
      title={t("chat.watchScreenHint")}
    >
      <Monitor size={13} aria-hidden="true" />
      <span>{t("chat.watchScreen")}</span>
    </Button>
  );
}
