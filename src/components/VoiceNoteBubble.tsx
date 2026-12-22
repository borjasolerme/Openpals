import { useState } from "react";
import { ChevronRight } from "lucide-react";

import { attachmentAudioUrl } from "@/lib/composer-attachments";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { reducedMotion } from "@/lib/reduced-motion";
import { AudioPlayer } from "./MediaPlayer";

export interface VoiceNoteAttachment {
  kind: "audio";
  path: string;
  mime: string;
  durationMs?: number;
  /** The words the note speaks; shown behind a collapsed Transcript, never as message body. */
  text?: string;
}

/** The words open under the note; they leave the page once it has closed over them. */
function Transcript({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const toggle = () => {
    setOpen(!open);
    setShown(!open || !reducedMotion());
  };
  return (
    <>
      <button
        type="button"
        onClick={toggle}
        data-test-voice-note-transcript=""
        aria-expanded={open}
        className="mt-1 flex items-center gap-0.5 self-start text-sm text-ink-secondary transition-colors hover:text-ink"
      >
        <ChevronRight size={12} aria-hidden="true" className={cn("transition-transform duration-fast", open && "rotate-90")} />
        {t("chat.voiceNote.transcript")}
      </button>
      <div
        inert={!open}
        onTransitionEnd={(event) => { if (event.target === event.currentTarget && !open) setShown(false); }}
        className={cn("grid grid-cols-1 transition-[grid-template-rows,opacity] duration-slower ease-standard", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
      >
        <div className="min-h-0 overflow-hidden">
          {shown && (
            <p className="mt-1 max-h-42 overflow-y-auto whitespace-pre-wrap pb-5 text-base leading-snug text-ink [mask-image:linear-gradient(#000_calc(100%-24px),transparent)]">{text}</p>
          )}
        </div>
      </div>
    </>
  );
}

export function VoiceNoteBubble({ attachment, className }: { attachment: VoiceNoteAttachment; className?: string }) {
  const url = attachmentAudioUrl(attachment.path);
  if (!url) return null;
  const transcript = attachment.text?.trim() ?? "";
  const { durationMs } = attachment;
  return (
    <div className={cn("flex w-full flex-col rounded-xl bg-inset/60 px-3 py-2", className)} data-test-voice-note="">
      <AudioPlayer
        src={url}
        countdown
        knownDuration={typeof durationMs === "number" && durationMs > 0 ? durationMs / 1000 : null}
        labels={{ play: t("chat.voiceNote.play"), pause: t("chat.voiceNote.pause"), seek: t("chat.voiceNote.seek"), blocked: t("chat.voiceNote.onLiveCall") }}
      />
      {transcript && <Transcript text={transcript} />}
    </div>
  );
}
