import { useEffect } from "react";
import { Music } from "lucide-react";

import { AudioPlayer, VideoPlayer } from "../MediaPlayer";
import { StageLoading, StageMessage, StageProblemState } from "./StageParts";
import type { StageFileProps } from "./use-stage-file";
import { useMessageMedia } from "@/hooks/use-message-media";
import { t } from "@/lib/i18n";
import { loadMessageAudio, loadMessageVideo } from "@/lib/message-media";

const LOADERS = { video: loadMessageVideo, audio: loadMessageAudio };

/** A video or a sound with its own controls. */
export function MediaFileContent({ path, name, message, kind }: StageFileProps & { kind: "video" | "audio" }) {
  const media = useMessageMedia((signal) => LOADERS[kind]({ path }, message, signal), t(kind === "video" ? "attach.videoUnavailable" : "attach.audioUnavailable"));
  const { load } = media;
  useEffect(() => { void load(); }, [load]);
  if (media.error) return media.error.retryable ? <StageProblemState problem="load" onRetry={() => void load()} /> : <StageMessage>{media.error.message}</StageMessage>;
  if (!media.src) return <StageLoading />;
  return <div className="stage-frame flex min-h-0 flex-1 items-center justify-center">
    {kind === "video"
      ? <VideoPlayer src={media.src} name={name} onError={media.fail} />
      : <div data-comment-block="" className="flex h-13 w-full max-w-140 items-center gap-2.5 rounded-xl bg-composer px-3 ring-[0.5px] ring-line">
        <Music size={16} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
        <AudioPlayer src={media.src} name={name} onError={media.fail} volume viewer />
      </div>}
  </div>;
}
