import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { ArrowUp, Check, Mic, Trash2 } from "lucide-react";

import type { StageConversation } from "./file-stage/conversation";
import { BotAvatar, InitialsAvatar } from "./Avatar";
import { SIMPLE_COMPOSER, SIMPLE_CONTROL, simplePillRadius, slotColors } from "./composer-simple";
import { useDesktopCapabilities } from "./DesktopCapabilities";
import { GlyphSwap } from "./GlyphSwap";
import type { BotButton } from "@/lib/bot-button";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useComposerDictation } from "@/lib/use-composer-dictation";
import { useStore } from "@/state/store";

/** Who a file's comments go to, shown in the comment box the way the composer shows it. */
export interface CommentRecipient { name: string; face: ReactNode; fill: string; button: BotButton }

const FACE_PX = 28;

export function useCommentRecipient(conversation: StageConversation | null): CommentRecipient | null {
  const { state } = useStore();
  if (!conversation) return null;
  if (conversation.ownerType === "group") {
    const group = state.groups.find((each) => each.id === conversation.ownerId);
    return group ? { name: group.name, face: <InitialsAvatar initials={group.name.slice(0, 1).toUpperCase()} size={FACE_PX} />, ...slotColors(undefined, true) } : null;
  }
  const bot = state.bots.find((each) => each.id === conversation.ownerId);
  return bot ? { name: bot.name, face: <BotAvatar bot={bot} size={FACE_PX} label="" />, ...slotColors(bot.color, false) } : null;
}

const LINE_PX = 20;
const MAX_LINES = 6;

function useGrowingField(text: string) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [tall, setTall] = useState(false);
  useLayoutEffect(() => {
    const input = field.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, LINE_PX * MAX_LINES)}px`;
    setTall(input.scrollHeight > LINE_PX * 1.5 || text.includes("\n"));
  }, [text]);
  return { field, tall };
}

export interface CommentBoxProps {
  /** One comment's own id: another comment takes focus and starts its own dictation. */
  id: string;
  label: string;
  fieldLabel: string;
  text: string;
  maxLength: number;
  recipient: CommentRecipient | null;
  onText: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
  /** Deletes what the comment is on, for one that is already there. */
  onRemove?: () => void;
  /** Backspace in an empty box takes this away. */
  onEmptyBackspace?: () => void;
  className?: string;
  style?: CSSProperties;
}

/** The small composer a comment on a file is written in. Enter saves it, Shift+Enter adds a line, Escape cancels. */
export function CommentBox({ id, label, fieldLabel, text, maxLength, recipient, onText, onSave, onCancel, onRemove, onEmptyBackspace, className, style }: CommentBoxProps) {
  const { field, tall } = useGrowingField(text);
  const { capabilities } = useDesktopCapabilities();
  const dictation = useComposerDictation({ draftId: `comment:${id}`, text, onText, available: capabilities.dictation.available });
  useEffect(() => field.current?.focus({ preventScroll: true }), [field, id]);

  const empty = !text.trim();
  const dictates = empty && capabilities.dictation.available;
  const shown = dictation.recording || dictates ? "mic" : "save";
  const save = () => {
    if (dictation.recording) dictation.stop();
    if (empty) onCancel();
    else onSave();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if ((event.key === "Backspace" || event.key === "Delete") && !text && onEmptyBackspace) {
      event.preventDefault();
      dictation.stop();
      onEmptyBackspace();
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (dictation.recording) dictation.stop();
      else onCancel();
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      save();
    }
    event.stopPropagation();
  };
  const onMain = () => {
    if (shown === "save") { save(); return; }
    dictation.toggle();
    field.current?.focus({ preventScroll: true });
  };
  const mainLabel = dictation.recording ? t("composer.dictation.stop") : dictates ? t("composer.dictation.start") : t("markup.noteSave");

  return <div role="dialog" aria-label={label} data-comment-box data-stage-chrome style={style}
    onPointerDown={(event) => event.stopPropagation()}
    className={cn("absolute z-10 w-90 max-w-[calc(100%-16px)] cursor-default animate-menu-in", className)}>
    <div className={cn(SIMPLE_COMPOSER, "flex min-h-11 items-end gap-2", simplePillRadius(tall))}>
      {recipient && <span role="img" aria-label={t("markup.sendsTo", { name: recipient.name })} className="flex size-7 shrink-0">{recipient.face}</span>}
      <textarea ref={field} rows={1} value={text} maxLength={maxLength} placeholder={t("markup.notePlaceholder")} aria-label={fieldLabel}
        onChange={(event) => onText(event.target.value)} onKeyDown={onKeyDown} readOnly={dictation.recording}
        className="min-h-7 min-w-0 flex-1 resize-none bg-transparent py-1 text-lg/5 text-ink outline-none placeholder:text-ink-quaternary" />
      {onRemove && <button type="button" className="flex size-7 shrink-0 items-center justify-center rounded-full text-danger hover:bg-danger/10"
        aria-label={t("markup.remove")} title={t("markup.remove")} onClick={onRemove}><Trash2 size={14} aria-hidden="true" /></button>}
      <button type="button" aria-label={mainLabel} title={mainLabel} disabled={shown === "save" && empty} onClick={onMain}
        style={shown === "save" ? recipient?.button.style : undefined}
        className={cn("flex size-7 shrink-0 items-center justify-center rounded-full transition-colors duration-150 disabled:cursor-default disabled:opacity-40",
          dictation.recording ? "animate-pulse bg-danger/20 text-danger"
            : shown === "mic" ? SIMPLE_CONTROL
            : recipient ? recipient.button.className : "bg-accent text-accent-ink")}>
        <GlyphSwap shown={shown} glyphs={{
          mic: <Mic size={16} strokeWidth={1.75} absoluteStrokeWidth className="[&_rect]:fill-current" />,
          save: onRemove ? <Check size={16} strokeWidth={2} absoluteStrokeWidth /> : <ArrowUp size={16} strokeWidth={2} absoluteStrokeWidth />,
        }} />
      </button>
    </div>
    {dictation.speechError && <p role="alert" className="mt-1 px-3 text-xs text-danger">{dictation.speechError}</p>}
  </div>;
}
