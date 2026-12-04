import { Code, Eye } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { ACTION_ICON } from "@/components/MessageActions";
import { IconButton } from "./ui/IconButton";

export interface RawToggleActionProps {
  active: boolean;
  onToggle: () => void;
  className?: string;
}

export function RawToggleAction({ active, onToggle, className }: RawToggleActionProps) {
  const label = t(active ? "chat.showRenderedMarkdown" : "chat.showRawMarkdown");
  return (
    <IconButton
      onClick={onToggle}
      label={label}
      aria-pressed={active}
      active={active}
      className={cn(
        "transition-opacity focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100",
        active ? "bg-fill opacity-100" : "opacity-0",
        className,
      )}
      icon={active ? <Eye {...ACTION_ICON} aria-hidden="true" /> : <Code {...ACTION_ICON} aria-hidden="true" />}
    />
  );
}

export interface RawMarkdownViewProps {
  text: string;
  className?: string;
}

/** Security: React escapes the source. */
export function RawMarkdownView({ text, className }: RawMarkdownViewProps) {
  return (
    <pre
      dir="auto"
      data-testid="raw-markdown-view"
      tabIndex={0}
      className={cn(
        "max-h-[36rem] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-hairline/30 bg-inset/50 p-3 font-mono text-base leading-relaxed text-ink select-text",
        className,
      )}
    >
      {text}
    </pre>
  );
}
