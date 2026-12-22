import { t } from "@/lib/i18n";
import { UNREAD_DIVIDER_FADE_MS } from "@/lib/unread-divider";
import { cn } from "@/lib/cn";

export function NewMessagesDivider({ fading }: { fading: boolean }) {
  return (
    <div
      role="separator"
      aria-label={t("chat.newMessagesAria")}
      data-unread-divider
      className={cn(
        "-mt-0.5 grid ease-out transition-[grid-template-rows,opacity,margin-bottom] motion-reduce:transition-none",
        fading ? "-mb-3.5 grid-rows-[0fr] opacity-0" : "-mb-2 grid-rows-[1fr] opacity-100",
      )}
      style={{ transitionDuration: `${UNREAD_DIVIDER_FADE_MS}ms` }}
    >
      <div className="min-h-0 overflow-hidden">
        <div aria-hidden="true" className="animate-msg-in flex items-center gap-2">
          <span className="h-px flex-1 bg-accent/20" />
          <span className="text-xs font-medium leading-4 text-accent-text uppercase">{t("chat.newMessages")}</span>
          <span className="h-px flex-1 bg-accent/20" />
        </div>
      </div>
    </div>
  );
}
