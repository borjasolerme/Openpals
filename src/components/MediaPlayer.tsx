import { LoaderCircle, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent, type Ref } from "react";
import { useMediaPlayer, type MediaPlayer } from "@/hooks/use-media-player";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { playTime } from "@/lib/play-time";
import { SidebarPopoverMenu } from "./SidebarPopoverMenu";

const AUDIO_SPEEDS = [1, 1.5, 2];
const VIEWER_AUDIO_SPEEDS = [1, 1.25, 1.5, 2];
const VIDEO_SPEEDS = [2, 1.5, 1, 0.5];
const speedLabel = (speed: number) => `${speed.toLocaleString()}×`;

export interface MediaLabels { play: string; pause: string; seek: string; blocked: string }

function mediaLabels(name: string): MediaLabels {
  return { play: t("attach.previewAudio", { name }), pause: t("media.pause"), seek: t("media.seek"), blocked: t("media.onLiveCall") };
}

const BAR_BUTTON = "flex h-6 shrink-0 items-center justify-center rounded-full px-1.5 text-sm tabular-nums transition-colors duration-fast";

function PlayButton({ player, labels, loading = false, onPress, className }: { player: MediaPlayer; labels: MediaLabels; loading?: boolean; onPress: () => void; className?: string }) {
  const label = player.playing ? labels.pause : player.blocked ? labels.blocked : labels.play;
  return (
    <button type="button" onClick={onPress} disabled={player.blocked || loading} aria-label={label} title={label}
      className={cn("flex shrink-0 items-center justify-center rounded-full transition-[background-color,opacity] duration-fast disabled:opacity-40", loading && "disabled:cursor-wait", className)}>
      {loading ? <LoaderCircle size={14} className="animate-spin" /> : player.playing ? <Pause size={13} className="fill-current" /> : <Play size={13} className="translate-x-px fill-current" />}
    </button>
  );
}

function Clock({ player, className }: { player: MediaPlayer; className?: string }) {
  return <span ref={player.clockRef} className={cn("shrink-0 text-xs tabular-nums", className)}>{playTime(player.countdown ? player.duration : 0)}</span>;
}

function Scrubber({ player, label }: { player: MediaPlayer; label: string }) {
  return <input type="range" dir="ltr" aria-label={label} className="media-scrubber min-w-0 flex-1" {...player.scrubberProps} />;
}

/** The controls of one sound: play, position, length and speed. */
export function AudioPlayer({ src, name, labels = mediaLabels(name ?? ""), knownDuration, countdown = false, volume = false, viewer = false, loading = false, onLoad, onError, className }: {
  /** Null until `onLoad` has fetched the sound. */
  src: string | null;
  name?: string;
  labels?: MediaLabels;
  knownDuration?: number | null;
  countdown?: boolean;
  /** Offers to mute it. */
  volume?: boolean;
  /** Alone in the file viewer: finer speeds and a quiet play button. */
  viewer?: boolean;
  loading?: boolean;
  /** The first press fetches the sound, which then plays. */
  onLoad?: () => void;
  onError?: () => void;
  className?: string;
}) {
  const player = useMediaPlayer({ knownDuration, countdown });
  const start = useRef(player.play);
  start.current = player.play;
  const fetched = Boolean(onLoad && src);
  useEffect(() => { if (fetched) start.current(); }, [fetched]);
  const speeds = viewer ? VIEWER_AUDIO_SPEEDS : AUDIO_SPEEDS;
  const nextSpeed = speeds[(speeds.indexOf(player.speed) + 1) % speeds.length]!;
  const quiet = "text-ink-secondary hover:bg-fill hover:text-ink";
  return (
    <div className={cn("flex w-full min-w-0 items-center gap-2", className)}>
      {src && <audio ref={player.mediaRef as Ref<HTMLAudioElement>} src={src} onError={onError} {...player.mediaProps} />}
      <PlayButton player={player} labels={labels} loading={loading} onPress={src ? player.toggle : () => onLoad?.()} className={cn("size-7", viewer ? "text-ink hover:bg-fill" : "bg-primary text-primary-ink hover:bg-primary-hover")} />
      {!countdown && <Clock player={player} className="text-ink-secondary" />}
      <Scrubber player={player} label={labels.seek} />
      {countdown ? <Clock player={player} className="text-ink-secondary" /> : <span className="shrink-0 text-xs tabular-nums text-ink-secondary">{playTime(player.duration)}</span>}
      <button type="button" onClick={() => player.setSpeed(nextSpeed)} aria-label={`${t("media.speed")}: ${speedLabel(player.speed)}`} title={t("media.speed")} className={cn(BAR_BUTTON, "min-w-8", quiet)}>
        {speedLabel(player.speed)}
      </button>
      {volume && (
        <button type="button" onClick={player.toggleMuted} aria-label={t(player.muted ? "media.unmute" : "media.mute")} title={t(player.muted ? "media.unmute" : "media.mute")} className={cn(BAR_BUTTON, quiet)}>
          {player.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
      )}
    </div>
  );
}

/** A video that plays at once, with its controls under it in the text colour around it. It fits the size container it is in. */
export function VideoPlayer({ src, name, onError }: { src: string; name: string; onError?: () => void }) {
  const player = useMediaPlayer({ countdown: true });
  const start = useRef(player.play);
  start.current = player.play;
  useEffect(() => { start.current(); }, [src]);
  const labels = mediaLabels(name);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== " " || (event.target instanceof Element && event.target.closest("button"))) return;
    event.preventDefault();
    player.toggle();
  };
  return (
    <div className="flex w-fit min-w-[min(20rem,100%)] max-w-full flex-col gap-3" onKeyDown={onKeyDown}>
      <video ref={player.mediaRef as Ref<HTMLVideoElement>} src={src} playsInline tabIndex={0} aria-label={name} onClick={player.toggle} onError={onError}
        className="mx-auto max-h-[calc(100cqh-2.5rem)] max-w-full rounded-lg outline-none" {...player.mediaProps} />
      <div className="flex h-6.5 items-center gap-2">
        <PlayButton player={player} labels={labels} onPress={player.toggle} className="size-6.5 bg-current/15 hover:bg-current/25 [&>svg]:text-ink" />
        <Scrubber player={player} label={labels.seek} />
        <span className="flex h-6.5 shrink-0 items-center gap-1 rounded-full bg-current/15 px-2.5 text-xs tabular-nums">
          <Clock player={player} />
        </span>
        <SidebarPopoverMenu ariaLabel={t("media.speed")} triggerTitle={t("media.speed")} triggerLabel={`${t("media.speed")}: ${speedLabel(player.speed)}`} align="end" placement="above" triggerClassName="rounded-full"
          items={VIDEO_SPEEDS.map((speed) => ({ key: String(speed), label: speedLabel(speed), checked: speed === player.speed, active: speed === player.speed, onSelect: () => player.setSpeed(speed) }))}
          renderTrigger={() => <span className={cn(BAR_BUTTON, "h-6.5 min-w-10 bg-current/15 hover:bg-current/25")}>{speedLabel(player.speed)}</span>} />
      </div>
    </div>
  );
}
