import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share } from "lucide-react";

import { cn } from "@/lib/cn";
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
import { MENU_HEADING, MENU_SHEET } from "./menu-recipe";
import { MenuItem } from "./ui/MenuItem";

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
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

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
      setOpen(false);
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
    setOpen(false);
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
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

      {motion.shown && (
        <div
          role="menu"
          data-side="bottom"
          aria-label={t("chat.export.options")}
          className={cn("absolute right-0 top-full z-40 mt-1 w-55 overflow-hidden", MENU_SHEET, motion.className)} {...motion.exitProps}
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
        </div>
      )}
    </div>
  );
}
