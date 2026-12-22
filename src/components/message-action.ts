import type { ReactNode } from "react";
import { iconButtonClass } from "./ui/IconButton";

export const ACTION_ICON = { size: 16, strokeWidth: 1.5 } as const;

/** A button of the tray that shows beside a message on hover: 24px, square-cornered. */
export const messageActionClass = iconButtonClass("sm", "shrink-0 rounded-md text-ink-tertiary");

export type MessageMenuItem = {
  key: string;
  icon: ReactNode;
  label: string;
  onSelect: () => void;
  title?: string;
  disabled?: boolean;
  /** Offered only while the chat's turn is not running. */
  idleOnly?: boolean;
};

export const MESSAGE_ROW = "data-message-row";
