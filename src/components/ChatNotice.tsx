import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

export interface ChatNoticeProps {
  children: ReactNode;
  tone?: "quiet" | "error";
  /** What the line leaves out, closed until asked for. */
  details?: ReactNode;
  detailsLabel?: string;
  actions?: ReactNode;
  className?: string;
  testId?: string;
}

/** A line about the conversation itself, between its messages: small, centred and without a box. */
export function ChatNotice({ children, tone = "quiet", details, detailsLabel = t("chat.error.details"), actions, className, testId }: ChatNoticeProps) {
  const ink = tone === "error" ? "text-danger" : undefined;
  return (
    <div role="note" data-tone={tone} data-testid={testId}
      className={cn("mx-auto flex min-h-6 w-full max-w-150 flex-col items-center justify-center gap-1 px-3 text-center text-sm text-ink-tertiary", className)}>
      {details ? (
        <details className="max-w-full">
          <summary className="cursor-pointer list-none break-words [&::-webkit-details-marker]:hidden">
            <span className={ink}>{children}</span> <span className="whitespace-nowrap">· <span className="underline-offset-2 hover:underline">{detailsLabel}</span></span>
          </summary>
          <div className="mt-1 whitespace-pre-wrap break-words text-start text-ink-secondary">{details}</div>
        </details>
      ) : <span className={cn("max-w-full break-words", ink)}>{children}</span>}
      {actions}
    </div>
  );
}
