import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { MENU_LINE, MENU_SHEET } from "./menu-recipe";

export const COMPOSER_MENU_SHEET = cn(MENU_SHEET, "absolute bottom-full start-2 z-20 mb-2 max-h-80 w-90 max-w-[calc(100%-1rem)] overflow-x-hidden overflow-y-auto overscroll-contain");

/** What an @ or / list shows when nothing matches what was typed after it. */
export function ComposerMenuEmpty({ children }: { children: ReactNode }) {
  return (
    <div role="status" data-composer-menu-empty className={cn(MENU_LINE, "justify-between text-ink-secondary")}>
      <span className="min-w-0 truncate">{children}</span>
      <span className="shrink-0 text-base text-ink-tertiary">{t("composer.menu.escHint")}</span>
    </div>
  );
}

export function ComposerMenuRow({
  icon,
  name,
  nameTag,
  description,
  kind,
  selected = false,
  className,
  type = "button",
  ...rest
}: {
  icon: ReactNode;
  name: string;
  nameTag?: ReactNode;
  description?: string;
  kind?: string;
  selected?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      {...rest}
      className={cn(
        "flex h-8 w-full min-w-0 shrink-0 items-center gap-2 rounded-menu-row px-2 text-start text-lg leading-5 text-ink touch:h-10",
        selected && "bg-menu-active",
        className,
      )}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">{icon}</span>
      <span className="shrink-0 truncate max-w-[60%]">{name}</span>
      {nameTag}
      {description && <span dir="auto" className="min-w-0 truncate text-base text-ink-tertiary">{description}</span>}
      {kind && <span className="ms-auto shrink-0 ps-2 text-end text-base text-ink-tertiary">{kind}</span>}
    </button>
  );
}
