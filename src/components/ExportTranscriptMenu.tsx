import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Copy, Download, Share } from "lucide-react";

import { popoverClosesOnKey, usePopoverDismiss } from "@/hooks/use-popover-dismiss";
import { cn } from "@/lib/cn";
import { isRtl, placeFloating, viewportSize, type Placement } from "@/lib/floating";
import { t } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { useMenuMotion } from "./MenuMotion";
import {
  copyTranscriptToClipboard,
  downloadMarkdownTranscript,
  formatTranscriptMarkdown,
  slugifyTranscriptFilename,
} from "@/lib/export-transcript";
import type { Message } from "@/state/store-types";
import { MENU_HEADING, MENU_SHEET, navigateMenu } from "./menu-recipe";
import { MenuItem } from "./ui/MenuItem";

const GAP_PX = 4;

export interface ExportTranscriptMenuProps {
  title: string;
  messages: readonly Message[];
  botName?: string;
  isGroup?: boolean;
  className?: string;
}

export function ExportTranscriptMenu({
  title,
  messages,
  botName,
  isGroup = false,
  className,
}: ExportTranscriptMenuProps) {
  const [open, setOpen] = useState(false);
  const motion = useMenuMotion(open);
  const [copyFailed, setCopyFailed] = useState(false);
  const [place, setPlace] = useState<Placement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const inside = useRef({ contains: (target: unknown) => [trigger.current, sheet.current].some((element) => element?.contains(target as Node)) });
  usePopoverDismiss(open, inside, () => setOpen(false));

  useLayoutEffect(() => {
    if (!open) return;
    const settle = () => {
      const anchor = trigger.current, menu = sheet.current;
      if (anchor && menu) setPlace(placeFloating(anchor.getBoundingClientRect(), { width: menu.offsetWidth, height: menu.offsetHeight }, viewportSize(), { side: "bottom", align: "end", gap: GAP_PX, rtl: isRtl(anchor) }));
    };
    settle();
    const width = window.innerWidth;
    // A phone keyboard changes only the window's height; the menu stays open for that.
    const onResize = () => window.innerWidth === width ? settle() : setOpen(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open]);

  // A hidden sheet cannot take focus, so this waits until it is placed.
  const placed = place !== null;
  useLayoutEffect(() => {
    if (open && placed) sheet.current?.focus({ preventScroll: true });
  }, [open, placed]);

  const closeToTrigger = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    navigateMenu(event);
    if (event.key !== "Tab" && !popoverClosesOnKey(event.nativeEvent)) return;
    event.preventDefault();
    event.stopPropagation();
    closeToTrigger();
  };

  const hasMessages = messages && messages.length > 0;

  const handleCopy = async () => {
    if (!hasMessages) return;
    const markdown = formatTranscriptMarkdown({
      title,
      messages,
      botName,
      isGroup,
    });
    const success = await copyTranscriptToClipboard(markdown);
    setCopyFailed(!success);
    if (success) {
      closeToTrigger();
      toast({ text: t("chat.export.copied"), tone: "success" });
    }
  };

  const handleDownload = () => {
    if (!hasMessages) return;
    const markdown = formatTranscriptMarkdown({
      title,
      messages,
      botName,
      isGroup,
    });
    const filename = slugifyTranscriptFilename(title);
    downloadMarkdownTranscript(filename, markdown);
    closeToTrigger();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t("chat.export.conversation")}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex size-8 items-center justify-center rounded-full transition-colors hover:bg-fill",
          open ? "text-accent" : "text-ink-secondary hover:text-ink",
          className,
        )}
        title={t("chat.export.conversationTitle")}
      >
        <Share size={18} />
      </button>

      {motion.shown && createPortal(
        <div
          ref={sheet}
          role="menu"
          tabIndex={-1}
          data-side={place?.side ?? "bottom"}
          aria-label={t("chat.export.options")}
          onKeyDown={onKeyDown}
          style={{ left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? undefined : "hidden" }}
          className={cn(MENU_SHEET, "fixed z-[60] w-55 overflow-hidden outline-none", motion.className)}
          {...motion.exitProps}
        >
          <div className={MENU_HEADING}>
            {t("chat.export.conversation")}
          </div>

          {!hasMessages ? (
            <div className="px-2 py-1.5 text-sm text-ink-secondary">
              {t("chat.export.empty")}
            </div>
          ) : (
            <>
              <MenuItem
                onClick={() => void handleCopy()}
                icon={<Copy size={16} />}
                label={t("chat.export.copy")}
              />

              {copyFailed && (
                <div role="status" className="px-2 py-1.5 text-sm text-ink-secondary">
                  {t("chat.export.noClipboard")}
                </div>
              )}

              <MenuItem onClick={handleDownload} icon={<Download size={16} />} label={t("chat.export.download")} />
            </>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
