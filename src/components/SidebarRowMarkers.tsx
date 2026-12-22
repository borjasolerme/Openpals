import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { isMacPlatform } from "@/lib/keyboard-shortcuts";
import type { Bot } from "@/state/store-types";
import { botAvatarProfile } from "../../shared/bot-avatar";
import { resolveBotAvatarOutcome } from "./Avatar";
import type { sidebarBotStatus } from "./SidebarBotActivity";

export function rowTone(selected: boolean): string {
  return selected ? "bg-raised" : "hover:bg-fill";
}

/** The colour behind a row or tile, which the status dot on its avatar is ring-cut against. */
export function rowSurface(selected: boolean): string {
  return selected
    ? "[--row:var(--color-raised)]"
    : "[--row:var(--color-panel)] max-md:[--row:var(--color-app)] hover:[--row:color-mix(in_srgb,var(--color-ink)_6%,var(--color-panel))]";
}

export type DotState = "waiting" | "unread" | "working" | "teammate" | "queued";

const DOTS = {
  waiting: { tone: "bg-(--color-warning-dot)", label: () => t("sidebar.preview.waiting"), testId: "waiting-dot" },
  unread: { tone: "bg-accent", label: () => t("task.unread"), testId: "unread-dot" },
  working: { tone: "bg-success", label: () => t("chat.activity.working"), testId: "working-dot" },
  teammate: { tone: "bg-accent", label: () => t("sidebar.preview.waitingOnTeammate"), testId: "teammate-wait-dot" },
  queued: { tone: "bg-ink-secondary", label: () => t("task.queued"), testId: "queued-dot" },
} as const satisfies Record<DotState, { tone: string; label: () => string; testId: string }>;

export function hasPicture(bot: Bot): boolean {
  const { avatarCrop, avatarUrl } = botAvatarProfile(bot);
  return resolveBotAvatarOutcome({ avatarCrop, hasUrl: Boolean(avatarUrl), imageFailed: false }) === "image";
}

/** The one state a bot's dot shows, the most pressing first. A mascot moves while it works, so only a picture has a dot
 * for that. */
export function botDot(bot: Bot, { waiting, working, teammateWait, queued }: ReturnType<typeof sidebarBotStatus>, unread: boolean): DotState | null {
  if (waiting) return "waiting";
  if (unread) return "unread";
  if (working) return hasPicture(bot) ? "working" : null;
  return teammateWait ? "teammate" : queued ? "queued" : null;
}

/** Whether the dot asks for the person, and so stands at the end of a row instead of on its avatar. */
export const asksForPerson = (state: DotState | null): boolean => state === "waiting" || state === "unread";

/** What a row leaves free for the dot at its end: beside both lines, and on the name line, which also clears the ⋯. */
export const ROW_DOT_ROOM = "me-5 max-md:me-0 touch:me-0";
export const ROW_NAME_BY_DOT = "pr-2 max-md:pr-7 touch:pr-7";

/** On the edge of what is drawn: a picture fills the avatar's box, and a mascot leaves a margin around itself. */
const AVATAR_SEATS = {
  avatar: { size: "size-2", picture: "bottom-0.5 right-0.5", mascot: "bottom-1.5 right-1.5" },
  tile: { size: "size-2.5", picture: "bottom-0.5 right-0.5", mascot: "bottom-2.25 right-2.25" },
} as const;

/** A state as a dot: cut out of the corner of a row's avatar or a tile's, or at the end of the row, where the ⋯ takes
 * its place on hover or focus. A touch screen always shows the ⋯, so there it sits just before it, on the name line. */
export function StatusDot({ state, seat, picture = false }: { state: DotState | null; seat: keyof typeof AVATAR_SEATS | "row"; picture?: boolean }) {
  if (!state) return null;
  const { tone, label, testId } = DOTS[state];
  const dot = cn("shrink-0 rounded-full", tone);
  if (seat !== "row") {
    const { size, ...corner } = AVATAR_SEATS[seat];
    return <span aria-hidden="true" data-testid={testId} title={label()} className={cn("absolute ring-2 ring-[var(--row)]", corner[picture ? "picture" : "mascot"], size, dot)} />;
  }
  return (
    <>
      <span aria-hidden="true" data-row-dot="" className="pointer-events-none absolute inset-y-0 end-3 flex items-center transition-opacity group-hover:opacity-0 group-focus-within:opacity-0 touch:opacity-0 max-md:hidden">
        <span data-testid={testId} title={label()} className={cn("size-2", dot)} />
      </span>
      <span aria-hidden="true" title={label()} className={cn("hidden size-2 self-center max-md:block touch:block", dot)} />
    </>
  );
}

/** What the row's markers show, said once for a screen reader; a waiting row's preview already says it. */
export function RowStatusText({ working = false, unread }: { working?: boolean; unread: boolean }) {
  const text = [working ? t("chat.activity.working") : "", unread ? t("task.unread") : ""].filter(Boolean).join(", ");
  return text ? <span className="sr-only">{text}</span> : null;
}

/** The pointer is always on some row: this one reaches over half the gap to its neighbours. */
export const ROW_REACH = "relative isolate before:absolute before:inset-x-0 before:-inset-y-0.5 before:-z-1";

/** The bot Ctrl+Tab would open now. */
export const ROW_CYCLING = "outline-2 -outline-offset-2 outline-ink";

/** What ⌘1 to ⌘9 open, shown while ⌘ is held. */
export function ShortcutKeycap({ number, className }: { number: number; className?: string }) {
  return (
    <kbd aria-hidden="true" data-shortcut-keycap="" className={cn("pointer-events-none flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md bg-raised px-1 font-sans text-xs text-ink-secondary shadow-sm ring-1 ring-line", className)}>
      {isMacPlatform() ? "⌘" : "Ctrl "}{number}
    </kbd>
  );
}
