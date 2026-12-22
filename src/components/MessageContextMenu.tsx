import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Reply } from "lucide-react";
import { copyText } from "@/lib/copy-text";
import { t } from "@/lib/i18n";
import type { Message } from "@/state/store-types";
import { Floating } from "./Floating";
import { MENU_SHEET, navigateMenu } from "./menu-recipe";
import { ACTION_ICON, type MessageMenuItem } from "./message-action";
import { EmojiPopover, ReactionBar, useReaction } from "./Reactions";
import { MenuItem } from "./ui/MenuItem";

/** What every message offers: to answer it, to copy it and, on a bot's own words, to react. */
export interface MessageBasics {
  threadId: string;
  message: Message;
  text: string;
  reactable: boolean;
  onReply: () => void;
}

export function replyAndCopy(onReply: () => void, text: string): MessageMenuItem[] {
  return [
    { key: "reply", icon: <Reply {...ACTION_ICON} />, label: t("chat.reply"), onSelect: onReply },
    ...(text.trim() ? [{ key: "copy", icon: <Copy {...ACTION_ICON} />, label: t("chat.copy"), onSelect: () => { void copyText(text); } }] : []),
  ];
}

const KEEPS_NATIVE_MENU = "a[href], img, video, audio, input, textarea, [contenteditable]:not([contenteditable=false]), [role=textbox]";

/** Links, pictures, fields and selected text keep the system's own menu. */
export function keepsNativeMenu(event: MouseEvent): boolean {
  if (event.target instanceof Element && event.target.closest(KEEPS_NATIVE_MENU)) return true;
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return false;
  return [...selection.getRangeAt(0).getClientRects()].some((box) =>
    event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom);
}

export function selectedTextIn(row: Element): string {
  const selection = window.getSelection();
  return selection && !selection.isCollapsed && row.contains(selection.anchorNode) && row.contains(selection.focusNode) ? selection.toString() : "";
}

/** The menu a right click on a message opens at the pointer, with the quick reactions over it. */
export function MessageContextMenu({ at, basics, selected, items, onClose }: {
  at: { x: number; y: number };
  basics: MessageBasics;
  selected: string;
  items: readonly MessageMenuItem[];
  onClose: () => void;
}) {
  const { threadId, message, text, reactable, onReply } = basics;
  const { mine, react } = useReaction(threadId, message);
  const [picking, setPicking] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const anchor = useMemo(() => ({ left: at.x, right: at.x, top: at.y, bottom: at.y }), [at.x, at.y]);
  useEffect(() => menu.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus({ preventScroll: true }), []);
  if (picking) return <EmojiPopover anchor={anchor} onPick={react} onClose={onClose} />;
  const basic = replyAndCopy(onReply, selected || text);
  const all = [...basic, ...items.filter((item) => !basic.some((one) => one.key === item.key))];
  return (
    <Floating anchor={anchor} gap={0} onClose={onClose} data-message-context-menu="" className="flex animate-menu-in flex-col items-start gap-1.5">
      {reactable && <ReactionBar mine={mine} onPick={(emoji) => { react(emoji); onClose(); }} onMore={() => setPicking(true)} />}
      <div
        ref={menu}
        role="menu"
        aria-label={t("chat.messageActions")}
        onKeyDown={(event) => event.key === "Tab" ? onClose() : navigateMenu(event)}
        className={`min-w-52 max-w-[calc(100vw-1rem)] ${MENU_SHEET}`}
      >
        {all.map((item) => (
          <MenuItem key={item.key} icon={item.icon} label={item.label} title={item.title} disabled={item.disabled}
            onClick={() => { onClose(); item.onSelect(); }} />
        ))}
      </div>
    </Floating>
  );
}
