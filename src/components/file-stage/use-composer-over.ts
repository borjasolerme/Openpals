import { useLayoutEffect, useState, type RefObject } from "react";

const GAP_PX = 16;

/** While a file covers its conversation, that conversation's composer floats over the file's lower edge and everything else
 * behind it is out of reach. Returns the height to keep clear for the composer. */
export function useComposerOver(stage: RefObject<HTMLElement | null>, over: boolean): number {
  const [room, setRoom] = useState(over ? 96 : GAP_PX);
  useLayoutEffect(() => {
    const element = stage.current;
    const host = element?.parentElement;
    if (!over || !element || !host) return;
    const dock = host.querySelector<HTMLElement>("[data-composer-dock]");
    const covered = dock ? coveredBy(host, dock).filter((each) => each !== element && !each.inert) : [];
    for (const each of covered) each.inert = true;
    host.dataset.stageOpen = "";
    const place = () => {
      const { left, width } = element.getBoundingClientRect();
      host.style.setProperty("--stage-left", `${left}px`);
      host.style.setProperty("--stage-width", `${width}px`);
      if (dock) setRoom(dock.offsetHeight + GAP_PX);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    if (dock) observer.observe(dock);
    return () => {
      observer.disconnect();
      delete host.dataset.stageOpen;
      host.style.removeProperty("--stage-left");
      host.style.removeProperty("--stage-width");
      for (const each of covered) each.inert = false;
    };
  }, [stage, over]);
  return room;
}

/** Everything in `host` beside the path down to `kept`. */
function coveredBy(host: HTMLElement, kept: HTMLElement): HTMLElement[] {
  const covered: HTMLElement[] = [];
  for (let element: HTMLElement | null = kept; element && element !== host; element = element.parentElement) {
    for (const sibling of element.parentElement?.children ?? []) if (sibling !== element && sibling instanceof HTMLElement) covered.push(sibling);
  }
  return covered;
}
