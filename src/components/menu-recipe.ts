export const MENU_SHEET = "menu-surface flex flex-col gap-0.5 p-1.5 [&_svg.lucide]:stroke-[1.5]";

export const MENU_HEADING = "px-2 pb-1 pt-2 text-sm text-ink-tertiary";

export const MENU_ROW =
  "group flex h-8 w-full min-w-0 shrink-0 items-center gap-2 rounded-menu-row px-2 text-left text-lg leading-5 text-ink hover:bg-menu-hover focus:bg-menu-hover active:bg-menu-active disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent touch:h-10";

/** Simple mode's rows pair a model name with a second line, so they grow with it instead of clipping at 32px. */
export const SIMPLE_MENU_ROW =
  "group flex min-h-8 w-full min-w-0 shrink-0 items-center gap-2 rounded-menu-row px-2 py-1 text-left text-lg leading-5 text-ink hover:bg-menu-hover focus:bg-menu-hover active:bg-menu-active disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent touch:min-h-touch";

export const SIMPLE_MENU_META = "min-w-0 max-w-full truncate text-base text-ink-tertiary";

export const MENU_LINE = "flex h-8 w-full min-w-0 shrink-0 items-center gap-2 px-2 text-lg leading-5 touch:h-10";

export const MENU_GUTTER = "flex size-4 shrink-0 items-center justify-center";

export const MENU_META = "min-w-0 max-w-[45%] shrink truncate text-base text-ink-tertiary";

export const MENU_LABEL = "flex h-6 shrink-0 items-end gap-2 px-2 pb-0.5 text-sm text-ink-tertiary";

export const MENU_SEPARATOR = "mx-2 my-1 h-[0.5px] shrink-0 bg-line";

export const MENU_NOTE = "px-2 py-1 text-sm text-ink-tertiary";

export const MENU_ICON = "shrink-0 text-ink-secondary";

export const MENU_TRAILING = "shrink-0 text-ink-tertiary rtl:-scale-x-100";

export const MENU_STROKE = 1.75;

/** Arrow keys, Home and End move focus through a menu's enabled buttons, wrapping at either end. */
export function navigateMenu(event: React.KeyboardEvent<HTMLDivElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
    : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
  buttons[next]?.focus();
}
