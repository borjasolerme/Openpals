import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";
import type { Bot } from "@/state/store-types";
import { useBotEditor } from "./BotEditorContext";

/** `teammate`: another bot may propose this change, which arrives as a card the person confirms. `owner`: only the
 * person changes it. */
export type ProposalKind = "teammate" | "owner";

function hasTeammate(bot: Bot, bots: ReadonlyArray<Bot>): boolean {
  return bots.some((candidate) => candidate.id !== bot.id && !candidate.hidden);
}

export function ProposalStatus({ bot, kind }: { bot: Bot; kind: ProposalKind }) {
  const { draft } = useBotEditor();
  const { state } = useStore();
  if (draft || !hasTeammate(bot, state.bots)) return null;
  return (
    <div className="mt-1 text-sm leading-snug text-ink-secondary">
      {t(kind === "teammate" ? "botSettings.proposal.teammate" : "botSettings.proposal.owner")}
    </div>
  );
}
