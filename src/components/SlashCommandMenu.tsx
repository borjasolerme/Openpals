import type { RefObject } from "react";
import { BookOpen, Sparkles, Target } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { ComposerSlashCommand } from "@/lib/composer-commands";
import { COMPOSER_MENU_SHEET, ComposerMenuEmpty, ComposerMenuRow } from "./ComposerMenuRow";
import { MENU_ICON, MENU_HEADING } from "./menu-recipe";
import type { MenuMotion } from "./MenuMotion";

/** The composer's / list: room commands like /goal, then the bot's skills. */
export function SlashCommandMenu({ listRef, motion, commands, highlight, onPick, onHighlight }: {
  listRef: RefObject<HTMLDivElement | null>;
  motion: MenuMotion;
  commands: ComposerSlashCommand[];
  highlight: number;
  onPick: (command: ComposerSlashCommand) => void;
  onHighlight: (index: number) => void;
}) {
  if (!motion.shown) return null;
  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label={t("composer.commands.aria")}
      className={cn(COMPOSER_MENU_SHEET, motion.className)} {...motion.exitProps}
    >
      {commands.length > 0 ? <div className={MENU_HEADING}>{t("composer.commands.title")}</div>
        : <ComposerMenuEmpty>{t("composer.commands.none")}</ComposerMenuEmpty>}
      {commands.map((command, index) => (
        <ComposerMenuRow
          key={`${command.kind}:${command.id}`}
          data-command-index={index}
          role="option"
          aria-selected={index === highlight}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(command)}
          onMouseEnter={() => onHighlight(index)}
          selected={index === highlight}
          icon={command.kind === "skill" ? (
            <Sparkles size={16} aria-hidden="true" className={MENU_ICON} />
          ) : command.id === "goal" ? (
            <Target size={16} aria-hidden="true" className={MENU_ICON} />
          ) : (
            <BookOpen size={16} aria-hidden="true" className={MENU_ICON} />
          )}
          name={command.label}
          nameTag={command.kind === "skill" ? (
            <span className="shrink-0 rounded-sm bg-fill-subtle px-1 text-xs text-ink-secondary">{t("composer.command.skillTag")}</span>
          ) : undefined}
          description={command.description}
        />
      ))}
    </div>
  );
}
