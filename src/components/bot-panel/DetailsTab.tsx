import { Sparkles } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useStoreDispatch } from "@/state/store-select";
import type { Bot } from "@/state/store-types";
import { useChatMoreItems } from "../ChatMoreMenu";
import { ModelPicker } from "../ModelPicker";
import type { SidebarMenuItem } from "../SidebarPopoverMenu";
import type { useBotSettingsDerived } from "../bot-settings/useBotSettingsDerived";
import type { OpenPage } from "./page-registry";
import { RoutineRows } from "./RoutineRows";
import { Card, RowIcon, rowCls, rowIconCls, RowText, titleCls } from "./rows";

type Derived = ReturnType<typeof useBotSettingsDerived>;

const CONVERSATION_ITEMS = ["find", "usage", "compact", "activity"];

/** A ⋯ menu item drawn as a panel row: the same label, icon, value and handler. */
export function ItemRow({ item }: { item: SidebarMenuItem }) {
  // Only the usage value is long text that should wrap; shortcuts and other values keep their full width.
  const wrapsValue = item.key === "usage";
  return (
    <button
      type="button"
      data-panel-item={item.key}
      disabled={item.disabled}
      aria-pressed={item.active || undefined}
      onClick={item.onSelect}
      className={cn(rowCls, "w-full text-left enabled:hover:bg-fill disabled:cursor-default disabled:opacity-45")}
    >
      <span className={cn(rowIconCls, "[&_svg]:size-4")} aria-hidden="true">{item.icon}</span>
      <span className={cn("min-w-0 truncate", titleCls, !wrapsValue && "flex-1", item.active && "text-accent-text")}>{item.label}</span>
      {item.value && <span className="shrink-0 text-sm tabular-nums text-ink-secondary">{item.value}</span>}
      {item.trailing && <span className={cn("flex items-center", wrapsValue ? "min-w-0 flex-1 justify-end text-right" : "shrink-0")}>{item.trailing}</span>}
    </button>
  );
}

export function DetailsTab({ bot, derived, onOpen }: {
  bot: Bot;
  derived: Derived;
  onOpen: OpenPage;
}) {
  const { items } = useChatMoreItems(bot);
  const dispatch = useStoreDispatch();
  const conversationItems = CONVERSATION_ITEMS.flatMap((key) => items.filter((item) => item.key === key));

  return (
    <div data-panel-tabpanel="details">
      <Card anchor="model">
        <div data-panel-row="model" className={rowCls}>
          <ModelPicker
            bot={bot}
            contained
            threadId={bot.threadId}
            label={<span className="flex min-w-0 flex-1 items-center gap-2.5"><RowIcon icon={Sparkles} /><RowText title={t("model.simple.model")} /></span>}
          />
        </div>
      </Card>

      {derived.botRoutines.length === 0 ? (
        <div data-panel-empty="routines" className="px-3 py-7 text-center text-base text-ink-tertiary">
          <p>{t("botPanel.routines.empty")}</p>
          <button
            type="button"
            data-panel-page="routines"
            onClick={() => onOpen("routines")}
            className="mt-1.5 rounded-md px-1.5 py-0.5 text-base font-medium text-ink-secondary hover:bg-fill-subtle hover:text-ink"
          >
            {t("botPanel.routines.add")}
          </button>
        </div>
      ) : (
        <RoutineRows
          routines={derived.botRoutines}
          color={bot.color}
          onOpenAll={() => onOpen("routines")}
          onOpen={(routine) => onOpen("routine", routine.id)}
          onToggle={(routine) => dispatch({ type: "updateRoutine", routineId: routine.id, patch: { enabled: !routine.enabled } })}
        />
      )}

      {conversationItems.length > 0 && (
        <Card label={t("botPanel.section.conversation")} anchor="conversation">
          {conversationItems.map((item) => <ItemRow key={item.key} item={item} />)}
        </Card>
      )}
    </div>
  );
}
