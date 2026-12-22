import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SidebarInboxButton } from "./SidebarInboxButton";
import { SidebarConnectApps } from "./SidebarConnectApps";
import { SidebarProfileMenu, useSimpleAccount, type ArchivedBots } from "./SidebarProfileMenu";
import { SIMPLE_TOP_BUTTON } from "./SidebarSimpleTop";

export function SidebarRailSeparator({ wide = false }: { wide?: boolean }) {
  return <div aria-hidden="true" data-sidebar-rail-separator="" className={cn("mx-auto h-px shrink-0 bg-hairline/70", wide ? "mb-1.5 mt-3 w-13.5" : "my-1.5 w-8")} />;
}

export function SimpleRailFooter({ plus, archived }: { plus: ReactNode; archived?: ArchivedBots }) {
  const account = useSimpleAccount(archived);
  return (
    <div data-sidebar-rail-footer="" className="relative flex flex-col items-center gap-2 px-2 pb-4 pt-2">
      <SidebarInboxButton className={SIMPLE_TOP_BUTTON} />
      <div className="relative flex">{plus}</div>
      <SidebarConnectApps circle />
      <SidebarProfileMenu iconOnly rail simple={account} />
    </div>
  );
}
