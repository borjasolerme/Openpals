import { useState, type CSSProperties, type ReactNode } from "react";
import { ArrowUp, AudioLines, ChevronUp, Clock, CornerDownRight, RotateCcw, Square } from "lucide-react";

import type { FollowUp } from "../../shared/follow-up";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { GlyphSwap } from "./GlyphSwap";
import { SidebarPopoverMenu, type SidebarMenuItem } from "./SidebarPopoverMenu";

const FOLLOW_UP_ICON = { steer: CornerDownRight, queue: Clock, restart: RotateCcw } as const;

export interface FollowUpMenu {
  /** What Enter does first, then the other one where the turn can be steered, then restart. */
  choices: FollowUp[];
  name: string;
  sendKey: string;
  alternateKey: string;
}

/** What pressing the round button does now. `wait` sends a message that waits for the running turn. */
export interface RoundAction {
  kind: "send" | "wait" | "stop";
  label: string;
  title: string;
  disabled?: boolean;
  /** `alternate`: pressed with Ctrl or ⌘. */
  onPress: (alternate: boolean) => void;
}

type RoundGlyph = RoundAction["kind"] | "call";

const ROUND_GLYPHS: Record<RoundGlyph, ReactNode> = {
  call: <AudioLines size={15} strokeWidth={1.75} absoluteStrokeWidth />,
  send: <ArrowUp size={16} strokeWidth={1.75} absoluteStrokeWidth />,
  wait: <Clock size={14} />,
  stop: <Square size={10} className="fill-current" />,
};

const CALL_GLYPH_IN = "[&_[data-call-button]>svg]:transition-[opacity,scale] [&_[data-call-button]>svg]:duration-base [&_[data-call-button]>svg]:ease-standard [&_[data-call-button]>svg]:starting:scale-50 [&_[data-call-button]>svg]:starting:opacity-0";

interface RoundLook { className: string; style?: CSSProperties }

export function ComposerRoundButton({ action, compact, look, from }: {
  action: RoundAction;
  compact: boolean;
  look: RoundLook;
  /** The icon this button takes over from when it appears in another one's place. */
  from?: RoundGlyph;
}) {
  const quiet = action.kind === "wait";
  return (
    <button
      type="button"
      onClick={(event) => {
        const secondOfDoubleClick = event.detail === 2;
        if (!secondOfDoubleClick) action.onPress(event.metaKey || event.ctrlKey);
      }}
      disabled={action.disabled}
      aria-label={action.label}
      title={action.title}
      data-composer-stop={action.kind === "stop" ? "slot" : undefined}
      style={quiet ? undefined : look.style}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full transition-colors duration-fast disabled:cursor-default",
        compact ? "size-7" : "size-8",
        quiet ? "bg-fill-strong text-ink-secondary hover:bg-fill-bold" : look.className,
      )}
    >
      <GlyphSwap shown={action.kind} from={from} glyphs={ROUND_GLYPHS} />
    </button>
  );
}

/** Simple mode's one round button: the call while there is nothing else to do, or `action`. The call keeps its own
 * element, and the icons cross-fade between the two as they do within one. */
export function ComposerRoundSlot({ action, look, ink, call }: { action: RoundAction | null; look: RoundLook; ink: string; call: ReactNode }) {
  const [last, setLast] = useState<{ now: RoundGlyph; before?: RoundGlyph }>({ now: action?.kind ?? "call" });
  const now = action?.kind ?? "call";
  if (last.now !== now) setLast({ now, before: last.now });
  if (action) return <ComposerRoundButton action={action} compact look={look} from={last.before} />;
  if (!call) return null;
  return (
    <div className={cn("relative flex shrink-0", last.before && CALL_GLYPH_IN)}>
      {call}
      {last.before && (
        <span
          aria-hidden="true"
          style={{ color: ink }}
          className="pointer-events-none absolute inset-0 grid scale-50 place-items-center opacity-0 transition-[opacity,scale] duration-base ease-standard starting:scale-100 starting:opacity-100"
        >
          {ROUND_GLYPHS[last.before]}
        </span>
      )}
    </div>
  );
}

/** The ways a message can meet the running turn, listed from a chevron beside Send. */
export function FollowUpChooser({ menu, compact, disabled, onChoose }: {
  menu: FollowUpMenu;
  compact: boolean;
  disabled: boolean;
  onChoose: (followUp: FollowUp) => void;
}) {
  const alternate = alternateOf(menu);
  const items = menu.choices.map((choice, index): SidebarMenuItem => {
    const Icon = FOLLOW_UP_ICON[choice];
    return {
      key: choice,
      label: t(`composer.followUp.${choice}`),
      subtitle: choice === "steer" ? t("settings.followUp.steer") : t(`composer.followUp.${choice}Hint`, { name: menu.name }),
      icon: <Icon size={16} aria-hidden="true" />,
      active: index === 0,
      value: index === 0 ? menu.sendKey : choice === alternate ? menu.alternateKey : undefined,
      disabled,
      onSelect: () => onChoose(choice),
    };
  });
  return (
    <SidebarPopoverMenu
      items={items}
      ariaLabel={t("composer.followUp.menu")}
      triggerTitle={t("composer.followUp.menu")}
      triggerClassName={cn(
        "flex shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-raised hover:text-ink",
        compact ? "h-7 w-5" : "h-8 w-6",
      )}
      renderTrigger={() => <ChevronUp size={14} aria-hidden="true" />}
    />
  );
}

function alternateOf(menu: FollowUpMenu): FollowUp | undefined {
  return menu.choices[1] === "restart" ? undefined : menu.choices[1];
}

/** Send's tooltip while a one-to-one bot works: what a press does, then what one with Ctrl or ⌘ does. */
export function followUpTitle(title: string, menu: FollowUpMenu | undefined): string {
  const alternate = menu && alternateOf(menu);
  return menu && alternate
    ? t("composer.followUp.buttonTitle", { title, key: menu.alternateKey, alternate: t(`composer.followUp.${alternate}`) })
    : title;
}
