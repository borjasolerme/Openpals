import { useEffect, useRef } from "react";

import { cn } from "@/lib/cn";
import { showStagePicture, type StagedPicture } from "@/lib/file-stage";
import { t } from "@/lib/i18n";

/** Height the strip takes above whatever is under it. */
export const FILMSTRIP_ROOM = 88;

/** The pictures of the message, under the open one. */
export function Filmstrip({ pictures, path, bottom }: { pictures: readonly StagedPicture[]; path: string; bottom: number }) {
  const current = useRef<HTMLButtonElement>(null);
  const index = Math.max(0, pictures.findIndex((picture) => picture.path === path));
  useEffect(() => { current.current?.scrollIntoView?.({ block: "nearest", inline: "center" }); }, [path]);
  return <div data-stage-chrome data-stage-filmstrip style={{ bottom }} className="absolute inset-x-0 z-[1] flex flex-col items-center gap-1.5">
    <div role="group" aria-label={t("attach.gallery")} className="flex max-w-[min(600px,calc(100%-2rem))] gap-1.5 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:none]">
      {pictures.map((picture, at) => <button key={picture.path} ref={at === index ? current : undefined} type="button" aria-current={at === index || undefined}
        aria-label={`${picture.name}, ${t("attach.position", { index: at + 1, count: pictures.length })}`} title={picture.name} onClick={() => showStagePicture(picture)}
        className={cn("size-12 shrink-0 overflow-hidden rounded-md transition-opacity duration-fast focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus",
          at === index ? "ring-2 ring-accent" : "opacity-65 ring-[0.5px] ring-line hover:opacity-100")}>
        <img src={picture.src} alt="" loading="lazy" draggable={false} className="size-full bg-inset object-cover" />
      </button>)}
    </div>
    <p aria-live="polite" className="max-w-[calc(100%-2rem)] truncate text-sm text-ink-tertiary tabular-nums">{pictures[index]!.name} · {index + 1} / {pictures.length}</p>
  </div>;
}
