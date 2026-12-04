import { LayoutGrid, Puzzle, Search, X, Zap } from "lucide-react";

import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";

import { useAutomationsNeedYou } from "./SidebarFooterNav";
import { SidebarPopoverMenu, type SidebarMenuItem } from "./SidebarPopoverMenu";
import { IconButton } from "./ui/IconButton";

/** The phone's bottom bar: a round button for the tools that are rows in the desktop sidebar, and a search pill. */
export function SidebarPhoneBar({ query, onQuery }: { query: string; onQuery: (query: string) => void }) {
  const { state, dispatch } = useStore();
  const automationsNeedYou = useAutomationsNeedYou();
  const items: SidebarMenuItem[] = [
    {
      key: "automations",
      label: t("sidebar.nav.automations"),
      icon: <Zap size={18} />,
      active: state.activeView === "routines",
      attention: automationsNeedYou,
      onSelect: () => dispatch({ type: "showRoutines", view: "list" }),
    },
    {
      key: "apps",
      label: t("sidebar.nav.apps"),
      icon: <Puzzle size={18} />,
      active: state.pluginsOpen,
      onSelect: () => dispatch({ type: "togglePlugins", open: true }),
    },
  ];
  return (
    <div data-sidebar-phone-bar className="px-3 pb-3 pt-1">
      <div className="flex items-center gap-2">
        <SidebarPopoverMenu
          items={items}
          ariaLabel={t("sidebar.tools")}
          triggerClassName="shrink-0 rounded-full"
          triggerTitle={t("sidebar.tools")}
          renderTrigger={({ open }) => (
            <span className={`relative flex size-11 items-center justify-center rounded-full border border-hairline text-ink ${open ? "bg-raised" : "bg-card"}`}>
              <LayoutGrid size={19} aria-hidden="true" />
              {automationsNeedYou && <span aria-hidden className="absolute right-1 top-1 size-2.5 rounded-full bg-danger ring-2 ring-app" />}
            </span>
          )}
        />
        <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-hairline bg-card pl-3.5 pr-1.5 text-ink-secondary focus-within:border-focus">
          <Search size={17} aria-hidden="true" className="shrink-0" />
          <input
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && onQuery("")}
            placeholder={t("sidebar.search")}
            aria-label={t("sidebar.searchAria")}
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-lg text-ink placeholder:text-ink-secondary focus:outline-none"
          />
          {query !== "" && (
            <IconButton
              onClick={() => onQuery("")}
              label={t("sidebar.searchClose")}
              className="shrink-0"
              icon={<X size={15} aria-hidden="true" />}
            />
          )}
        </div>
      </div>
    </div>
  );
}
