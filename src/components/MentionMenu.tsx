import type { RefObject } from "react";
import { Users } from "lucide-react";
import type { Bot } from "@/state/store-types";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { normalizeState } from "@/lib/mascot";
import { mentionRowDescription } from "@/lib/mentions";
import { BotAvatar } from "./Avatar";
import { COMPOSER_MENU_SHEET, ComposerMenuEmpty, ComposerMenuRow } from "./ComposerMenuRow";
import type { MenuMotion } from "./MenuMotion";

/** One row of the @ list: a bot or everyone. */
export type MentionChoice = { id: string; name: string; bot?: Bot; all?: { count: number } };

/** The composer's @ list, shared by every composer that tags bots. */
export function MentionMenu({ listRef, motion, choices, highlight, everyoneCount, onPick, onHighlight, className }: {
  listRef: RefObject<HTMLDivElement | null>;
  motion: MenuMotion;
  choices: MentionChoice[];
  highlight: number;
  everyoneCount: number;
  onPick: (choice: MentionChoice) => void;
  onHighlight: (index: number) => void;
  className?: string;
}) {
  if (!motion.shown) return null;
  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label={t("composer.mention.aria")}
      className={cn(COMPOSER_MENU_SHEET, motion.className, className)} {...motion.exitProps}
    >
      {choices.length === 0 && <ComposerMenuEmpty>{t("composer.mention.none")}</ComposerMenuEmpty>}
      {choices.map((choice, i) => {
        const description = mentionRowDescription(choice.bot ? { kind: "bot", title: choice.bot.title.trim() }
          : choice.all ? { kind: "all", count: choice.all.count } : { kind: "everyone", count: everyoneCount });
        return (
          <ComposerMenuRow
            key={choice.id}
            id={`composer-mention-${choice.id}`}
            data-mention-index={i}
            role="option"
            aria-selected={i === highlight}
            onClick={() => onPick(choice)}
            onMouseEnter={() => onHighlight(i)}
            selected={i === highlight}
            icon={choice.bot ? (
              <BotAvatar
                bot={choice.bot}
                state={normalizeState(choice.bot.mascotExpression) ?? "happy"}
                size={20}
                animated={i === highlight}
              />
            ) : (
              <span className="flex size-5 items-center justify-center rounded-full bg-fill text-ink-secondary">
                <Users size={12} aria-hidden="true" />
              </span>
            )}
            name={choice.name}
            description={description || undefined}
            kind={choice.bot ? t("composer.mention.agent") : t("composer.mention.channel")}
          />
        );
      })}
    </div>
  );
}
