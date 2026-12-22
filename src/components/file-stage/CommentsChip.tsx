import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { MessageCircle, Trash2 } from "lucide-react";

import { useMenuMotion } from "../MenuMotion";
import { MENU_SEPARATOR, MENU_SHEET, navigateMenu } from "../menu-recipe";
import { IconButton } from "../ui/IconButton";
import { MenuItem } from "../ui/MenuItem";
import { popoverClosesOnKey, usePopoverDismiss } from "@/hooks/use-popover-dismiss";
import { cn } from "@/lib/cn";
import { commentedText, type FileComment } from "@/lib/file-quote";
import { openFileStage } from "@/lib/file-stage";
import { isRtl, placeFloating, viewportSize, type Placement } from "@/lib/floating";
import { t } from "@/lib/i18n";

const GAP_PX = 6;

const countLabel = (count: number) => count === 1 ? t("stage.comments.one") : t("stage.comments.count", { count });

/** The comments on files a message will carry, as one chip whose menu goes to each and takes them away. */
export function CommentsChip({ comments, onRemove }: { comments: readonly FileComment[]; onRemove: (ids: readonly string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Placement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const motion = useMenuMotion(open);
  const inside = useRef({ contains: (target: unknown) => [trigger.current, sheet.current].some((element) => element?.contains(target as Node)) });
  usePopoverDismiss(open, inside, () => setOpen(false));
  useLayoutEffect(() => {
    if (!open) return;
    const settle = () => {
      const anchor = trigger.current, menu = sheet.current;
      if (anchor && menu) setPlace(placeFloating(anchor.getBoundingClientRect(), { width: menu.offsetWidth, height: menu.offsetHeight }, viewportSize(), { side: "top", gap: GAP_PX, rtl: isRtl(anchor) }));
    };
    settle();
    sheet.current?.focus({ preventScroll: true });
    window.addEventListener("resize", settle);
    return () => window.removeEventListener("resize", settle);
  }, [open, comments.length]);

  const label = countLabel(comments.length);
  const jump = (comment: FileComment) => {
    const { path, name, spot } = comment.file;
    const { threadId, messageId } = comment.source;
    setOpen(false);
    openFileStage({ path, name, message: { threadId, messageId } }, trigger.current, { jump: { text: commentedText(comment), spot } });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    navigateMenu(event);
    if (event.key !== "Tab" && !popoverClosesOnKey(event.nativeEvent)) return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    trigger.current?.focus();
  };
  return <>
    <button ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
      className="flex h-7 items-center gap-1.5 rounded-full bg-accent px-2.5 text-base font-medium whitespace-nowrap text-accent-ink hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
      <MessageCircle size={14} aria-hidden="true" className="fill-current" />{label}
    </button>
    {motion.shown && createPortal(
      <div ref={sheet} role="menu" aria-label={label} tabIndex={-1} data-side={place?.side ?? "top"} {...motion.exitProps} onKeyDown={onKeyDown}
        style={{ left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? undefined : "hidden" }}
        className={cn(MENU_SHEET, "fixed z-[60] max-h-[min(24rem,calc(100vh-1rem))] w-85 max-w-[calc(100vw-1rem)] overflow-y-auto outline-none", motion.className)}>
        {comments.map((comment) => <div key={comment.id} className="flex items-center gap-0.5">
          <MenuItem label={comment.comment} title={comment.comment} subtitle={[comment.file.name, comment.file.place].filter(Boolean).join(", ")} onClick={() => jump(comment)} className="min-w-0 flex-1" />
          <IconButton role="menuitem" label={`${t("markup.remove")}: ${comment.comment}`} title={t("markup.remove")} icon={<Trash2 size={14} aria-hidden="true" />} className="shrink-0"
            onClick={() => { onRemove([comment.id]); sheet.current?.focus({ preventScroll: true }); }} />
        </div>)}
        <div role="separator" className={MENU_SEPARATOR} />
        <MenuItem tone="danger" icon={<Trash2 aria-hidden="true" />} label={t("stage.comments.clear")} onClick={() => onRemove(comments.map(({ id }) => id))} />
      </div>, document.body,
    )}
  </>;
}
