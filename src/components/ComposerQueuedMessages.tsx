import { CornerDownRight, Pencil, Trash2 } from "lucide-react";

import type { SteerQueueReason } from "../../shared/wire";
import { t } from "@/lib/i18n";
import { replySnippet } from "@/lib/replies";
import { splitTranscriptCitations } from "@/lib/citations";
import { Button } from "./ui/Button";
import { IconButton } from "./ui/IconButton";

const ATTACHMENT_TAG = /<attached-(?:image|file)\s/;
const IMAGE_TAG = /<attached-image\s/;

/** A queued head that carries an image can only steer when the engine takes images mid-turn. Otherwise the composer's
 * "Send now" becomes "Stop and send": the queued message drains once the turn ends, instead of a dead action. */
export function queuedImageNeedsStop(text: string | undefined, steerImages: boolean | undefined, group = false): boolean {
  return !group && Boolean(text && IMAGE_TAG.test(text)) && steerImages !== true;
}

function queuedMessageLabel(text: string): string {
  return splitTranscriptCitations(text).citations.length || ATTACHMENT_TAG.test(text) ? replySnippet(text, 500) : text;
}

export function composerCanSteerQueuedMessages(
  busy: boolean,
  locked: boolean,
  pendingCount: number,
  approvalPending = false,
): boolean {
  return busy && !locked && !approvalPending && pendingCount > 0;
}

export function roomSteersQueued(busyEngineCanSteer: boolean, busyBotId: string | null | undefined): boolean {
  return busyEngineCanSteer || !busyBotId;
}

const DOUBLE_ENTER_STEER_WINDOW_MS = 1_500;

export function doubleEnterSteerWindowExpiresAt(
  prevPendingCount: number,
  pendingCount: number,
  busy: boolean,
  canSteer: boolean,
  now = Date.now(),
): number | null {
  if (!busy || !canSteer) return null;
  return pendingCount > prevPendingCount ? now + DOUBLE_ENTER_STEER_WINDOW_MS : null;
}

export function doubleEnterSteersQueue(
  windowExpiresAt: number,
  now: number,
  pendingCount: number,
  hasContent: boolean,
): boolean {
  return !hasContent && pendingCount > 0 && now < windowExpiresAt;
}

export function QueuedComposerMessages({
  items,
  onSteer,
  steerMode = "all",
  steering = false,
  steerInterrupts = false,
  held = false,
  onCancel,
  onEdit,
}: {
  items: Array<{ queueId: string; text: string; reason?: SteerQueueReason }>;
  onSteer?: () => void;
  steerMode?: "all" | "next";
  steering?: boolean;
  steerInterrupts?: boolean;
  held?: boolean;
  onCancel: (queueId: string) => void;
  onEdit?: (queueId: string) => void;
}) {
  if (!items.length) return null;

  const multiple = items.length > 1;
  const steerLabel = steering
    ? t("composer.queued.steering")
    : multiple
      ? steerMode === "all"
        ? t("composer.queued.steerAll")
        : t("composer.queued.steerNext")
      : t("composer.queued.steer");
  const steerDescription = steerInterrupts
    ? multiple
      ? steerMode === "all"
        ? t("composer.queued.steerAllInterruptHint", { count: items.length })
        : t("composer.queued.steerNextInterruptHint")
      : t("composer.queued.steerInterruptHint")
    : multiple
      ? steerMode === "all"
        ? t("composer.queued.steerAllHint", { count: items.length })
        : t("composer.queued.steerNextHint")
      : t("composer.queued.steerHint");

  return (
    <div
      className="relative z-[1] mx-3 -mb-3 max-h-36 overflow-y-auto rounded-t-2xl border border-b-0 border-composer-ring bg-composer pb-3"
      aria-label={
        items.length === 1
          ? t("composer.queued.regionOne")
          : t("composer.queued.regionMany", { count: items.length })
      }
      aria-live="polite"
    >
      {held && <p className="px-3 pt-2 text-sm text-ink-secondary">{t("composer.queued.roomHeld")}</p>}
      {items.some((item) => item.reason === "group-turn") && (
        <p className="px-3 pt-2 text-sm text-ink-secondary">{t("composer.queued.groupTurn")}</p>
      )}
      {items.some((item) => item.reason === "capacity") && (
        <p className="px-3 pt-2 text-sm text-ink-secondary">
          {t("composer.queued.capacity")}
        </p>
      )}
      <ul className="divide-y divide-hairline/25" aria-label={t("composer.queued.list")}>
        {items.map((item, index) => {
          const label = queuedMessageLabel(item.text);
          return <li key={item.queueId} className="flex min-h-10 min-w-0 items-center gap-2 px-2.5 py-1.5">
            <CornerDownRight
              size={14}
              strokeWidth={1.8}
              className="shrink-0 text-ink-secondary"
              aria-hidden="true"
            />
            <span dir="auto" className="min-w-0 flex-1 truncate text-lg text-ink" title={label}>
              {label}
            </span>
            {index === 0 && onSteer && (
              <Button
                variant="ghost"
                onClick={onSteer}
                disabled={steering}
                aria-label={steering ? t("composer.queued.steeringAria") : steerDescription}
                title={steerDescription}
                className="shrink-0 disabled:cursor-wait"
              >
                <CornerDownRight
                  size={13}
                  strokeWidth={2}
                  className={steering ? "animate-pulse" : undefined}
                  aria-hidden="true"
                />
                {steerLabel}
              </Button>
            )}
            {onEdit && (
              <IconButton
                onClick={() => onEdit(item.queueId)}
                label={t("composer.queued.editAria", { index: index + 1, count: items.length })}
                title={t("composer.queued.editTitle")}
                icon={<Pencil size={14} aria-hidden="true" />}
                className="shrink-0"
              />
            )}
            <IconButton
              onClick={() => onCancel(item.queueId)}
              label={t("composer.queued.deleteAria", { index: index + 1, count: items.length })}
              title={t("composer.queued.deleteTitle")}
              icon={<Trash2 size={14} aria-hidden="true" />}
              className="shrink-0"
            />
          </li>;
        })}
      </ul>
    </div>
  );
}
