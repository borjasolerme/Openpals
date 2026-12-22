import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMessageMedia } from "@/hooks/use-message-media";
import type { TranscriptFileAttachment } from "@/lib/composer-attachments";
import { cn } from "@/lib/cn";
import { openFileStage } from "@/lib/file-stage";
import { t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import { loadMessageAudio, loadMessageVideoLink } from "@/lib/message-media";
import { useNearScreen } from "@/lib/on-screen";
import { playTime } from "@/lib/play-time";
import { saveFailureText, useLocalFileSave, type MessageAttachmentContext } from "./AttachmentPreview";
import { FileThumbnail } from "./FileCard";
import { SaveIconButton } from "./HtmlFilePreview";
import { AudioPlayer } from "./MediaPlayer";

interface MessageMediaProps { file: TranscriptFileAttachment; message: MessageAttachmentContext }
type FileSave = ReturnType<typeof useLocalFileSave>;

/** Safari shows the first frame of a paused video only when the address asks for a moment in it. */
const FIRST_FRAME = "#t=0.001";
const DEFAULT_RATIO = 16 / 9;
const RATIO_BOUNDS = { min: 1 / 2, max: 2.5 };

function SaveError({ save }: { save: FileSave }) {
  return save.state === "failed" ? <p role="alert" className="text-xs text-danger">{saveFailureText(save)}</p> : null;
}

/** The first frame and the length of a video, read once it is near the screen; a press opens it in the file stage. */
export function VideoAttachment({ file, message }: MessageMediaProps) {
  const frame = useRef<HTMLDivElement>(null);
  const near = useNearScreen(frame);
  const [link, setLink] = useState<string | null>(null);
  const [poster, setPoster] = useState<{ ratio: number; duration: number } | null>(null);
  const save = useLocalFileSave(file.path, file.name, message);
  const { path } = file;
  const { threadId, messageId } = message;
  useEffect(() => {
    if (!near) return;
    const controller = new AbortController();
    loadMessageVideoLink({ path }, { threadId, messageId }, controller.signal)
      .then((url) => { if (!controller.signal.aborted) setLink(url); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [near, path, threadId, messageId]);
  return (
    <div className="flex w-fit min-w-0 max-w-full flex-col gap-1">
      <div ref={frame} title={file.name} style={{ aspectRatio: poster?.ratio ?? DEFAULT_RATIO }} className="group/video relative h-48 max-w-full self-start overflow-hidden rounded-xl bg-inset">
        {link && (
          <video src={`${link}${FIRST_FRAME}`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true"
            className={cn("absolute inset-0 size-full object-cover transition-opacity duration-base", poster ? "opacity-100" : "opacity-0")}
            onLoadedMetadata={({ currentTarget: { videoWidth, videoHeight, duration } }) => {
              if (videoWidth > 0) setPoster({ ratio: Math.min(Math.max(videoWidth / videoHeight, RATIO_BOUNDS.min), RATIO_BOUNDS.max), duration });
            }}
            onError={() => { setLink(null); setPoster(null); }} />
        )}
        <button type="button" onClick={(event) => openFileStage({ path, name: file.name, message }, event.currentTarget)} aria-label={t("attach.previewVideo", { name: file.name })}
          className="absolute inset-0 flex items-center justify-center rounded-[inherit] ring-[0.5px] ring-inset ring-line transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
          <span className="flex size-12 items-center justify-center rounded-full bg-black/60 text-white"><Play size={20} className="translate-x-px fill-current" aria-hidden="true" /></span>
        </button>
        {poster && Number.isFinite(poster.duration) && (
          <span className="pointer-events-none absolute end-2 bottom-2 rounded-full bg-black/60 px-2 py-0.5 text-xs tabular-nums text-white">{playTime(poster.duration)}</span>
        )}
        <div className="absolute end-2 top-2 rounded-full bg-composer opacity-0 transition-opacity group-hover/video:opacity-100 focus-within:opacity-100 touch:opacity-100">
          <SaveIconButton name={file.name} save={save} retryable={save.retryable} />
        </div>
      </div>
      <SaveError save={save} />
    </div>
  );
}

export function AudioAttachment({ file, message }: MessageMediaProps) {
  const sound = useMessageMedia((signal) => loadMessageAudio(file, message, signal), t("attach.audioUnavailable"));
  const save = useLocalFileSave(file.path, file.name, message);
  const simple = !useAdvancedMode();
  return (
    <div className={cn("chat-card flex max-w-full flex-col gap-2 px-3 py-2.5 text-start", simple ? "w-85 rounded-xl" : "w-88.5")}>
      <div className="flex items-center gap-3">
        <FileThumbnail kind="audio" />
        <span dir="auto" title={file.name} className="min-w-0 flex-1 truncate text-lg font-medium text-ink [unicode-bidi:isolate]">{file.name}</span>
        <SaveIconButton name={file.name} save={save} retryable={save.retryable} />
      </div>
      <AudioPlayer src={sound.src} name={file.name} loading={sound.loading} onLoad={() => void sound.load()} onError={sound.fail} volume />
      {sound.error && <p role="alert" className="text-xs text-danger">{sound.error.message}</p>}
      <SaveError save={save} />
    </div>
  );
}
