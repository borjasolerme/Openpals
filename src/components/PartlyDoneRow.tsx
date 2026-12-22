import { t } from "@/lib/i18n";
import { ChatNotice } from "./ChatNotice";
import { Button } from "./ui/Button";

/** A turn whose reply came back but a step it ran failed or wasn't allowed: done in part, not broken. The step's
 * own row still shows its error; the cause stays one click away. */
export function PartlyDoneRow({ cause, onRetry }: { cause: string; onRetry?: () => void }) {
  return (
    <ChatNotice details={cause} actions={onRetry && <Button variant="ghost" size="sm" onClick={onRetry}>{t("chat.retry")}</Button>}>
      {t("chat.error.partial")}
    </ChatNotice>
  );
}
