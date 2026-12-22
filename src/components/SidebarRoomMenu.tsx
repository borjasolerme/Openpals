import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BellDot, Check, CheckCheck, Pencil, Pin, PinOff, TextQuote, Trash2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { nextRename } from "@/lib/rename";
import { useStoreRef } from "@/state/store-ref";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { CopyConversationIdItem } from "./CopyConversationIdItem";
import { useHeldMenuMotion } from "./MenuMotion";
import type { RoomMenuState } from "./SidebarGroupRow";
import { togglePin } from "./bot-order";
import { MENU_SEPARATOR, MENU_SHEET, navigateMenu } from "./menu-recipe";
import { IconButton } from "./ui/IconButton";
import { Input } from "./ui/Input";
import { MenuItem } from "./ui/MenuItem";

export function RoomContextMenu({
  menu,
  onClose,
  onDelete,
}: {
  menu: RoomMenuState | null;
  onClose: () => void;
  onDelete: (groupId: string) => void;
}) {
  const motion = useHeldMenuMotion(menu);
  const shown = motion.value;
  const dispatch = useStoreDispatch(), store = useStoreRef();
  const group = useStoreSelector((s) => shown ? s.groups.find((g) => g.id === shown.groupId) : undefined);
  const [renaming, setRenaming] = useState(false);
  const [describing, setDescribing] = useState(false);
  const [draft, setDraft] = useState(group?.name ?? "");
  const [descriptionDraft, setDescriptionDraft] = useState(group?.description ?? "");

  useEffect(() => {
    if (!menu) return;
    const named = store.state().groups.find((g) => g.id === menu.groupId);
    setDraft(named?.name ?? ""); setDescriptionDraft(named?.description ?? "");
    setRenaming(false);
    setDescribing(false);
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest("[data-room-menu]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onClose);
    };
  }, [menu, onClose]);

  if (!motion.shown || !group || !shown) return null;
  const isBotChat = Boolean(group.dm);
  const saveRename = () => {
    const name = nextRename(group.name, draft);
    if (name) dispatch({ type: "patchGroup", groupId: group.id, patch: { name } });
    onClose();
  };
  const saveDescription = () => {
    const trimmed = descriptionDraft.trim();
    if (trimmed !== (group.description ?? "")) {
      dispatch({ type: "patchGroup", groupId: group.id, patch: { description: trimmed } });
    }
    onClose();
  };
  const top = Math.min(shown.y, window.innerHeight - 280);
  const left = Math.min(shown.x, window.innerWidth - 240);
  return createPortal(
    <div
      data-room-menu
      data-sidebar
      role="menu"
      aria-label={t("sidebar.bot.actions", { name: group.name })}
      onKeyDown={navigateMenu}
      style={{ top, left }}
      className={cn("fixed z-40 w-57 overflow-hidden", MENU_SHEET, motion.className)} {...motion.exitProps}
    >
      {describing ? (
        <div className="flex items-center gap-1 px-2 py-1">
          <Input
            autoFocus
            value={descriptionDraft}
            maxLength={120}
            placeholder={t("sidebar.room.descriptionPlaceholder")}
            aria-label={t("sidebar.room.descriptionAria", { name: group.name })}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setDescriptionDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                saveDescription();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                onClose();
              }
            }}
            className="min-w-0 flex-1"
          />
          <IconButton size="lg" onClick={saveDescription} label={t("sidebar.room.saveDescription")} title={t("common.save")} className="shrink-0" icon={<Check size={15} />} />
          <IconButton size="lg" onClick={onClose} label={t("common.cancel")} title={t("common.cancel")} className="shrink-0" icon={<X size={15} />} />
        </div>
      ) : renaming ? (
        <div className="flex items-center gap-1 px-2 py-1">
          <Input
            autoFocus
            value={draft}
            maxLength={100}
            aria-label={t("sidebar.room.renameAria", { name: group.name })}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                saveRename();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                onClose();
              }
            }}
            className="min-w-0 flex-1"
          />
          <IconButton size="lg" onClick={saveRename} label={isBotChat ? t("sidebar.room.saveChatName") : t("sidebar.room.saveChannelName")} title={t("common.save")} className="shrink-0" icon={<Check size={15} />} />
          <IconButton size="lg" onClick={onClose} label={isBotChat ? t("sidebar.room.cancelChatRename") : t("sidebar.room.cancelChannelRename")} title={t("common.cancel")} className="shrink-0" icon={<X size={15} />} />
        </div>
      ) : (
        <>
        <MenuItem
          onClick={() => { togglePin(dispatch, store.state(), group); onClose(); }}
          icon={group.pinned ? <PinOff size={16} /> : <Pin size={16} />}
          label={t(group.pinned ? "sidebar.bot.unpin" : "sidebar.bot.pin")}
        />
        <MenuItem
          onClick={() => { dispatch({ type: "patchGroup", groupId: group.id, patch: { unread: !group.unread } }); onClose(); }}
          icon={group.unread ? <CheckCheck size={16} /> : <BellDot size={16} />}
          label={t(group.unread ? "sidebar.bot.simple.markRead" : "sidebar.bot.simple.markUnread")}
        />
        <div role="separator" className={MENU_SEPARATOR} />
        <MenuItem
          onClick={() => {
            setDraft(group.name);
            setRenaming(true);
          }}
          icon={<Pencil size={16} />}
          label={isBotChat ? t("sidebar.room.renameChat") : t("sidebar.room.renameChannel")}
        />
        </>
      )}
      {!renaming && !isBotChat && (
        <MenuItem
          onClick={() => {
            setDescriptionDraft(group.description ?? "");
            setDescribing(true);
          }}
          icon={<TextQuote size={16} />}
          label={t("sidebar.room.setDescription")}
        />
      )}
      <CopyConversationIdItem threadId={group.threadId} />
      <MenuItem
        onClick={() => {
          onClose();
          onDelete(group.id);
        }}
        tone="danger"
        icon={<Trash2 size={16} />}
        label={isBotChat ? t("sidebar.room.deleteChat") : t("sidebar.room.deleteChannel")}
      />
    </div>,
    document.body,
  );
}
