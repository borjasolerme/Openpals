import { t } from "@/lib/i18n";
import { api, openBot } from "@/state/store";
import { toast, toastError } from "@/lib/toast";
import type { Action, Bot } from "@/state/store-types";

/** Brings an archived bot back and opens it. */
async function restoreBot(bot: Pick<Bot, "id" | "name">, dispatch: (action: Action) => void): Promise<void> {
  try {
    const response = await api(`/api/bots/${bot.id}`, {
      method: "PATCH",
      body: JSON.stringify({ hidden: false }),
    });
    dispatch({ type: "botPatched", bot: response.bot });
    openBot(dispatch, response.bot);
    toast({ text: t("sidebar.archived.restored", { name: bot.name }) });
  } catch (cause) {
    toastError(cause);
  }
}

/** Archives a bot already checked with currentArchivableBot, moves to another bot when it was the open one, and offers Undo. */
export async function archiveBot(bot: Bot, context: {
  bots: readonly Bot[];
  selectedId: string | null;
  dispatch: (action: Action) => void;
}): Promise<void> {
  const { dispatch } = context;
  const activeBots = context.bots.filter((candidate) => !candidate.hidden);
  try {
    const response = await api(`/api/bots/${bot.id}`, {
      method: "PATCH",
      body: JSON.stringify({ hidden: true }),
    });
    dispatch({ type: "botPatched", bot: response.bot });
    if (context.selectedId === bot.id) {
      const next = activeBots.find((candidate) => candidate.id !== bot.id);
      if (next) openBot(dispatch, next);
    }
    toast({
      text: t("sidebar.bot.archived", { name: bot.name }),
      action: { label: t("common.undo"), onClick: () => void restoreBot(bot, dispatch) },
    });
  } catch (cause) {
    toastError(cause);
  }
}
