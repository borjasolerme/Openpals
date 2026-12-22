import { t } from "@/lib/i18n";
import { plainErrorLine } from "@/lib/plain-error";
import { Banner } from "./ui/Banner";

export function ChatErrorBanner({ message, onDismiss }: { message: string | null; onDismiss: () => void }) {
  if (!message) return null;
  const plain = plainErrorLine(message);
  return (
    <div className="relative z-[1] mb-2 w-full px-5">
      <Banner
        key={message}
        tone="danger"
        className="mx-auto"
        title={plain ?? message}
        body={plain && <details><summary className="cursor-pointer">{t("chat.error.details")}</summary><p dir="auto" className="mt-1 break-words">{message}</p></details>}
        onDismiss={onDismiss}
        dismissLabel={t("chat.error.dismiss")}
      />
    </div>
  );
}
