import { t } from "@/lib/i18n";

/** Something the app did, or could not do, that is worth a word but not an error. */
export type ChatNotice =
  | { kind: "thread-gone" | "bot-gone" | "steer-images"; botName: string | null }
  | { kind: "note"; botName: null; text: string };

export function chatNoticeText(notice: ChatNotice): string {
  switch (notice.kind) {
    case "note": return notice.text;
    case "steer-images": return t("composer.queued.steerImagesHeld");
    case "bot-gone": return t("thread.botGone");
    case "thread-gone": return notice.botName ? t("thread.goneShowing", { name: notice.botName }) : t("thread.gone");
  }
}
