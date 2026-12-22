import { useEffect, useRef, useState } from "react";
import { Plus, UserMinus } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { nextMemberIds } from "@/lib/room-members";
import { useStore } from "@/state/store";
import type { Bot, Group } from "@/state/store-types";
import { BotAvatar } from "../Avatar";
import { rowCls, titleCls } from "../bot-panel/rows";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { SearchField } from "../ui/SearchField";

const SEARCH_FROM = 8;

/** Who is in the group: each opens its own chat; one leaves after a second click, and others join from the list below. */
export function MembersTab({ group, members }: { group: Group; members: Bot[] }) {
  const { state, dispatch } = useStore();
  const [leaving, setLeaving] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const addRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (leaving) cancelRef.current?.focus(); }, [leaving]);

  const others = state.bots.filter((bot) => !bot.hidden && !group.memberIds.includes(bot.id));
  const words = query.trim().toLocaleLowerCase();
  const found = others.filter((bot) => !words || bot.name.toLocaleLowerCase().includes(words));
  const save = (picked: Set<string>) =>
    dispatch({ type: "patchGroup", groupId: group.id, patch: { memberIds: nextMemberIds(group.memberIds, picked, state.bots.map((bot) => bot.id)) } });
  const remove = (id: string) => {
    save(new Set(group.memberIds.filter((member) => member !== id)));
    setLeaving(null);
  };
  const stopAdding = () => {
    setAdding(false);
    setQuery("");
    requestAnimationFrame(() => addRef.current?.focus());
  };

  return (
    <div data-room-members>
      <ul>
        {members.map((bot) => (
          <li key={bot.id} data-room-member={bot.id} className={cn(rowCls, "group/member relative rounded-lg hover:bg-fill")}>
            <BotAvatar bot={bot} size={24} resting />
            {leaving === bot.id ? (
              <div role="alertdialog" aria-label={t("room.members.removeConfirm", { name: bot.name })} className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  event.stopPropagation();
                  setLeaving(null);
                }}>
                <span className="min-w-0 flex-1 text-base text-ink">{t("room.members.removeConfirm", { name: bot.name })}</span>
                <Button ref={cancelRef} size="sm" onClick={() => setLeaving(null)}>{t("common.cancel")}</Button>
                <Button size="sm" variant="danger" onClick={() => remove(bot.id)}>{t("people.remove")}</Button>
              </div>
            ) : (
              <>
                <button type="button" onClick={() => dispatch({ type: "select", id: bot.id })} className={cn(titleCls, "min-w-0 flex-1 truncate text-left after:absolute after:inset-0")}>{bot.name}</button>
                {members.length > 1 && (
                  <IconButton
                    size="sm"
                    label={t("room.members.remove", { name: bot.name })}
                    onClick={() => setLeaving(bot.id)}
                    icon={<UserMinus size={14} aria-hidden="true" />}
                    className="relative opacity-0 group-focus-within/member:opacity-100 group-hover/member:opacity-100 touch:opacity-100"
                  />
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {!adding ? (
        <button ref={addRef} type="button" data-room-add-member onClick={() => setAdding(true)} className={cn(rowCls, "w-full rounded-lg text-left text-ink-secondary hover:bg-fill hover:text-ink")}>
          <span className="flex size-6 shrink-0 items-center justify-center"><Plus size={15} aria-hidden="true" /></span>
          <span className="text-lg md:text-base">{t("room.members.add")}</span>
        </button>
      ) : (
        <div data-room-adding className="mt-2 border-t border-line-subtle pt-2.5"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            event.preventDefault();
            event.stopPropagation();
            stopAdding();
          }}>
          {others.length >= SEARCH_FROM && <SearchField value={query} onChange={setQuery} label={t("botSettings.search")} className="mb-1.5" />}
          {found.length === 0 && <p role="status" className="px-3 py-5 text-center text-base text-ink-tertiary">{t(others.length ? "library.noMatches" : "room.members.everyoneIn")}</p>}
          <ul>
            {found.map((bot) => (
              <li key={bot.id}>
                <button type="button" aria-label={t("room.members.addNamed", { name: bot.name })} onClick={() => save(new Set([...group.memberIds, bot.id]))} className={cn(rowCls, "w-full rounded-lg text-left hover:bg-fill")}>
                  <BotAvatar bot={bot} size={24} animated={false} />
                  <span className={cn(titleCls, "min-w-0 flex-1 truncate")}>{bot.name}</span>
                  <Plus size={15} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-end"><Button size="sm" onClick={stopAdding}>{t("botSettings.simple.done")}</Button></div>
        </div>
      )}
    </div>
  );
}
