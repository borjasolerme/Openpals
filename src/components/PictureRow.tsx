import { useLayoutEffect, useMemo, useRef, useState, type HTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { layoutPictures, PICTURE_GAP, type PictureSize } from "@/lib/picture-row";
import { AttachmentThumbnail, type PreviewImage } from "./AttachmentPreview";

const UNMEASURED_WIDTH = 560;

export interface RowPicture { key: string; image: PreviewImage; frameProps?: HTMLAttributes<HTMLElement> }

/** Pictures side by side at one height; the last tile counts those that do not fit, and opens the viewer at itself. */
export function PictureRow({ pictures, onOpen, eager = false, align = "start" }: {
  pictures: RowPicture[];
  onOpen: (index: number) => void;
  eager?: boolean;
  align?: "start" | "end";
}) {
  const row = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(UNMEASURED_WIDTH);
  const [sizes, setSizes] = useState<Readonly<Record<string, PictureSize>>>({});
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const measure = () => { if (element.clientWidth > 0) setAvailable(element.clientWidth); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const layout = useMemo(() => layoutPictures(pictures.map(({ key }) => sizes[key] ?? null), available), [pictures, sizes, available]);
  return (
    <div ref={row} className={cn("flex w-[min(35rem,70vw)] max-w-full", align === "end" && "justify-end")} style={{ gap: PICTURE_GAP }}>
      {layout.widths.map((width, index) => {
        const { key, image, frameProps } = pictures[index]!;
        return (
          <div key={key} className="min-w-0" title={image.name} {...frameProps}>
            <AttachmentThumbnail key={image.src} image={image} eager={eager} onPreview={() => onOpen(index)}
              size={{ width, height: layout.height }} more={index === layout.widths.length - 1 ? layout.folded : 0}
              onSize={(size) => setSizes((known) => ({ ...known, [key]: size }))} />
          </div>
        );
      })}
    </div>
  );
}
