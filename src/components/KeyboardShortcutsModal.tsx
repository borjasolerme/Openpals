import { useRef, useState } from "react";

import { filterShortcutGroups, isMacPlatform, shortcutGroupsFor, shortcutKeysForPlatform } from "@/lib/keyboard-shortcuts";
import { t } from "@/lib/i18n";
import { useSendKey } from "@/lib/send-key";
import { Dialog, DialogBody, DialogHeader, DialogPanel } from "./ui/Dialog";
import { Input } from "./ui/Input";
import { KeyCaps } from "./ui/Kbd";

export function KeyboardShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog open={open} onClose={onClose} initialFocusRef={inputRef}>
      {(panelRef, close) => (
        <DialogPanel ref={panelRef} size="xl">
          <ShortcutsContent inputRef={inputRef} onClose={close} />
        </DialogPanel>
      )}
    </Dialog>
  );
}

function ShortcutsContent({ inputRef, onClose }: { inputRef: React.Ref<HTMLInputElement>; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const isMac = isMacPlatform();
  const groups = filterShortcutGroups(shortcutGroupsFor(useSendKey()), query, isMac);
  return (
    <>
      <DialogHeader title={t("shortcuts.title")} onClose={onClose} closeLabel={t("shortcuts.close")}>
        <Input ref={inputRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder={t("shortcuts.search")} aria-label={t("shortcuts.search")} className="mt-4 w-full sm:max-w-80" />
      </DialogHeader>
      <DialogBody>
        {groups.length === 0
          ? <p role="status" className="py-8 text-center text-base text-ink-secondary">{t("shortcuts.none", { query: query.trim() })}</p>
          : <div className="gap-12 sm:columns-2">
              {groups.map((group) => (
                <section key={group.labelKey} className="mb-5 break-inside-avoid">
                  <h3 className="flex h-control items-center text-sm text-ink-tertiary">{t(group.labelKey)}</h3>
                  <ul>
                    {group.items.map((item) => (
                      <li key={item.id} className="flex min-h-8.5 items-center justify-between gap-4 border-b-[0.5px] border-line-subtle py-1.5 text-base text-ink">
                        <span>{t(item.labelKey)}</span>
                        <KeyCaps keys={shortcutKeysForPlatform(item, isMac)} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>}
      </DialogBody>
    </>
  );
}
