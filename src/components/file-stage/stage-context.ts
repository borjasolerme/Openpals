import { createContext, useContext, useEffect } from "react";

import type { useLocalFileSave } from "../AttachmentPreview";
import type { StageZoom } from "@/lib/file-stage";

export interface StageSelection {
  /** Where in the file the selection is: a page, a cell, a line. */
  place?: string;
  text: string;
  /** The end of the selection in the window, where the Comment button goes. */
  anchor: { left: number; top: number; bottom: number };
  clear: () => void;
}

export interface StagePages { current: number; total: number; goTo: (page: number) => void }

/** What the stage's toolbar and a viewer share. A viewer says what it can do (`showZoom`, `showMatches`, `showPages`,
 * `offerComment`) and draws at the `zoom`, `query` and `match` the toolbar holds. */
export interface StageControls {
  zoom: StageZoom;
  query: string;
  match: number;
  save: ReturnType<typeof useLocalFileSave>;
  /** The toolbar slot for a viewer's own buttons. */
  actions: HTMLElement | null;
  showZoom: (percent: number | null) => void;
  showMatches: (count: number | null) => void;
  showPages: (pages: StagePages | null) => void;
  offerComment: (selection: StageSelection | null) => void;
  /** A frame's key presses, which never reach the window around it. */
  onFrameKey: (event: KeyboardEvent) => void;
  /** A frame's wheel events, so a trackpad pinch over it zooms the stage. */
  onFrameWheel: (event: WheelEvent) => void;
}

export const StageContext = createContext<StageControls | null>(null);

export function useStage(): StageControls {
  const stage = useContext(StageContext);
  if (!stage) throw new Error("A file viewer needs the file stage around it");
  return stage;
}

export function useShownZoom(percent: number): void {
  const { showZoom } = useStage();
  useEffect(() => {
    showZoom(percent);
    return () => showZoom(null);
  }, [percent, showZoom]);
}

export function useStageMatches(count: number): void {
  const { showMatches } = useStage();
  useEffect(() => {
    showMatches(count);
    return () => showMatches(null);
  }, [count, showMatches]);
}
