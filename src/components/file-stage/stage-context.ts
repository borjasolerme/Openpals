import { createContext, useContext, useEffect, useRef } from "react";

import type { useLocalFileSave } from "../AttachmentPreview";
import type { FileSpot } from "@/lib/file-quote";
import type { StageJump } from "@/lib/file-stage";

/** Something in the open file that a comment can be about. */
export interface StageTarget {
  /** Where in the file it is: a page, a cell, a line, an area. */
  place?: string;
  /** Its text, or nothing for a picture or an area without any. */
  text: string;
  /** Where it is in the window now: it moves as the file scrolls and zooms. */
  rects: () => DOMRect[];
  /** Running text, which is tinted line by line where anything else gets a ring. */
  lines?: boolean;
  /** How the viewer finds it again. */
  spot?: FileSpot;
  clear: () => void;
}

/** Where a jump ended: nowhere in particular when its part of the file is gone. */
export type StageLanding = Pick<StageTarget, "rects" | "lines">;

export interface StagePages { current: number; total: number; goTo: (page: number) => void }

export type StageKeyListener = (event: KeyboardEvent) => boolean;

/** What the stage's header and a viewer share. A viewer says what it can do (`showZoom`, `showMatches`, `showPages`,
 * `offerComment`) and draws at the `zoom`, `query` and `match` the header holds. */
export interface StageControls {
  /** 1 fits the document to the stage's width. */
  zoom: number;
  query: string;
  match: number;
  /** Clicks and drags pick what to comment on instead of doing what they do in the viewer. */
  commenting: boolean;
  setCommenting: (commenting: boolean) => void;
  save: ReturnType<typeof useLocalFileSave>;
  /** The header slot for a viewer's own controls. */
  actions: HTMLElement | null;
  /** The slot after the comment button, for marking up a picture. */
  markupSlot: HTMLElement | null;
  showZoom: (shown: boolean) => void;
  showMatches: (count: number | null) => void;
  showPages: (pages: StagePages | null) => void;
  offerComment: (target: StageTarget | null) => void;
  /** Height the composer over the file takes from the bottom. */
  bottomRoom: number;
  /** Hears the keys pressed in the stage before the stage does. It returns whether it used one. */
  onKeys: (listener: StageKeyListener | null) => void;
  /** Takes in a frame whose document this window can reach: its keys, pinches, text and elements then count as the
   * stage's own. Returns what lets it go. */
  joinFrame: (frame: HTMLIFrameElement) => () => void;
  /** A press on the empty area around a picture. */
  close: () => void;
  /** Takes focus back from a frame that keeps its keys to itself. */
  takeFocus: () => void;
  /** Keeps the picture in place, for one with marks that moving to another would lose. */
  holdPicture: (held: boolean) => void;
  /** A comment's place to show, until a viewer says where it `land`ed. */
  jump: StageJump | null;
  land: (landing: StageLanding) => void;
}

export const StageContext = createContext<StageControls | null>(null);

export function useStage(): StageControls {
  const stage = useContext(StageContext);
  if (!stage) throw new Error("A file viewer needs the file stage around it");
  return stage;
}

/** Puts the zoom buttons in the header while the viewer is drawn. */
export function useStageZoom(): number {
  const { zoom, showZoom } = useStage();
  useEffect(() => {
    showZoom(true);
    return () => showZoom(false);
  }, [showZoom]);
  return zoom;
}

export function useStageKeys(listener: StageKeyListener): void {
  const { onKeys } = useStage();
  const latest = useRef(listener);
  latest.current = listener;
  useEffect(() => {
    onKeys((event) => latest.current(event));
    return () => onKeys(null);
  }, [onKeys]);
}

export function useStageMatches(count: number): void {
  const { showMatches } = useStage();
  useEffect(() => {
    showMatches(count);
    return () => showMatches(null);
  }, [count, showMatches]);
}

/** Shows the comment the person jumped to. `go` returns null while its part of the file is not drawn yet. */
export function useStageJump(go: (jump: StageJump) => StageLanding | null): void {
  const { jump, land } = useStage();
  useEffect(() => {
    const landing = jump && go(jump);
    if (landing) land(landing);
  });
}
