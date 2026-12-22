import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from "react";
import { isLiveCallRunning, useLiveMedia } from "@/lib/live-call-media";
import { playTime } from "@/lib/play-time";
import { speaker } from "@/lib/tts";

const SEEK_STEP_S = 5;

/**
 * Playback of one <audio> or <video>. The position is written straight to the scrubber and the clock on each frame, so
 * playing renders nothing. Only one thing speaks at a time: playing claims the app's voice, which pauses any other.
 * Nothing plays during a Live call, whose microphone would pick it up.
 */
export function useMediaPlayer({ knownDuration = null, countdown = false }: {
  knownDuration?: number | null;
  /** The clock shows what is left instead of what has played. */
  countdown?: boolean;
} = {}) {
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const scrubberRef = useRef<HTMLInputElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const releaseVoice = useRef<(() => void) | null>(null);
  const frame = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(knownDuration);
  const [speed, setSpeedState] = useState(1);
  const [muted, setMuted] = useState(false);
  const onLiveCall = isLiveCallRunning(useLiveMedia().phase);

  const paint = useCallback(() => {
    const media = mediaRef.current;
    if (!media) return;
    const at = media.currentTime;
    const clock = playTime(countdown && duration !== null ? duration - at : at);
    if (clockRef.current && clockRef.current.textContent !== clock) clockRef.current.textContent = clock;
    const scrubber = scrubberRef.current;
    if (!scrubber || !duration) return;
    scrubber.value = String(at);
    scrubber.style.setProperty("--played", `${Math.min(100, (at / duration) * 100)}%`);
    const spoken = `${playTime(at)} / ${playTime(duration)}`;
    if (scrubber.getAttribute("aria-valuetext") !== spoken) scrubber.setAttribute("aria-valuetext", spoken);
  }, [countdown, duration]);

  useEffect(() => {
    paint();
    if (!playing) return;
    const follow = () => {
      paint();
      frame.current = requestAnimationFrame(follow);
    };
    frame.current = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame.current);
  }, [playing, paint]);
  useEffect(() => () => releaseVoice.current?.(), []);

  const giveBackVoice = (release = releaseVoice.current) => {
    if (!release || releaseVoice.current !== release) return;
    release();
    releaseVoice.current = null;
  };
  const play = () => {
    const media = mediaRef.current;
    if (!media || onLiveCall) return;
    giveBackVoice();
    const release = speaker.claimExternalVoice(() => media.pause());
    releaseVoice.current = release;
    // A refused play() never fires pause, so the claim comes back here if it is still this attempt's.
    void media.play().catch(() => giveBackVoice(release));
  };
  const toggle = () => {
    // The element's paused state, not ours: play events are queued, so a second press before onPlay must still pause.
    if (mediaRef.current?.paused === false) mediaRef.current.pause();
    else play();
  };
  const seek = (seconds: number) => {
    const media = mediaRef.current;
    if (!media || !Number.isFinite(seconds)) return;
    media.currentTime = Math.min(Math.max(0, seconds), duration ?? seconds);
    paint();
  };
  const setSpeed = (next: number) => {
    setSpeedState(next);
    if (mediaRef.current) mediaRef.current.playbackRate = next;
  };
  const toggleMuted = () => {
    setMuted(!muted);
    if (mediaRef.current) mediaRef.current.muted = !muted;
  };

  return {
    playing, duration, speed, muted, clockRef, countdown,
    blocked: onLiveCall && !playing,
    play, toggle, seek, setSpeed, toggleMuted,
    mediaProps: {
      preload: "metadata" as const,
      onLoadedMetadata: (event: SyntheticEvent<HTMLMediaElement>) => {
        const media = event.currentTarget;
        media.playbackRate = speed;
        media.muted = muted;
        if (Number.isFinite(media.duration) && media.duration > 0) setDuration(media.duration);
      },
      onPlay: () => setPlaying(true),
      onPause: (event: SyntheticEvent<HTMLMediaElement>) => {
        // A queued pause can land after playback already resumed.
        if (!event.currentTarget.paused) return;
        setPlaying(false);
        giveBackVoice();
      },
      onEnded: () => {
        setPlaying(false);
        giveBackVoice();
      },
    },
    mediaRef,
    scrubberProps: {
      ref: scrubberRef,
      min: 0,
      max: duration ?? 0,
      step: 0.1,
      defaultValue: 0,
      disabled: !duration,
      "aria-valuetext": `${playTime(0)} / ${playTime(duration)}`,
      onChange: (event: SyntheticEvent<HTMLInputElement>) => seek(Number(event.currentTarget.value)),
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        event.stopPropagation();
        seek((mediaRef.current?.currentTime ?? 0) + (event.key === "ArrowRight" ? SEEK_STEP_S : -SEEK_STEP_S));
      },
    },
  };
}

export type MediaPlayer = ReturnType<typeof useMediaPlayer>;
