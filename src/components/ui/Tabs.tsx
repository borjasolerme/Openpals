import type { HTMLAttributes, ReactNode, WheelEvent } from "react";
import { cn } from "@/lib/cn";
import { chooseWithArrows } from "./roving-focus";

export interface TabOption<T extends string | number> {
  value: T;
  label: ReactNode;
  title?: string;
  /** Extra attributes for the tab's button, `data-*` hooks included. */
  attrs?: Record<`data-${string}`, string | undefined>;
}

export interface TabsProps<T extends string | number> extends Omit<HTMLAttributes<HTMLDivElement>, "id" | "onChange"> {
  /** Names the tabs and, with each value, the ids that tie a tab to its `TabPanel`. */
  id: string;
  label: string;
  options: readonly TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

const scrollSideways = (event: WheelEvent<HTMLElement>) => {
  if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) event.currentTarget.scrollLeft += event.deltaY;
};

export const tabId = (id: string, value: string | number) => `${id}-tab-${value}`;
export const tabPanelId = (id: string) => `${id}-panel`;

/** The row that switches the view under it. A choice among settings is a `SegmentedControl`. */
export function Tabs<T extends string | number>({ id, label, options, value, onChange, className, ...props }: TabsProps<T>) {
  return (
    <div {...props} role="tablist" aria-label={label} onKeyDown={chooseWithArrows} onWheel={scrollSideways}
      className={cn("flex min-w-0 gap-0.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button key={option.value} type="button" role="tab" id={tabId(id, option.value)} aria-selected={on} aria-controls={tabPanelId(id)}
            tabIndex={on ? 0 : -1} title={option.title} {...option.attrs} onClick={() => onChange(option.value)}
            className={cn("flex h-6.5 shrink-0 items-center gap-1.5 rounded-full px-2 text-base transition-colors duration-fast touch:h-9 touch:px-3",
              "focus-visible:-outline-offset-2",
              on ? "bg-fill text-ink" : "text-ink-secondary hover:bg-fill hover:text-ink")}>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** What the chosen tab shows. */
export function tabPanelProps(id: string, value: string | number) {
  return { role: "tabpanel", id: tabPanelId(id), "aria-labelledby": tabId(id, value) } as const;
}
