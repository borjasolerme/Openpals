export interface SvgSize { width: number; height: number }

const FALLBACK_SIZE: SvgSize = { width: 800, height: 600 };
const MIN_PIXEL_RATIO = 2;
const MAX_SIDE_PX = 8192;

/** The size an SVG was drawn at, from its viewBox. */
export function svgSize(svg: string): SvgSize {
  const [, , width = 0, height = 0] = (/\bviewBox="([^"]+)"/.exec(svg)?.[1] ?? "").trim().split(/[\s,]+/).map(Number);
  return width > 0 && height > 0 ? { width, height } : FALLBACK_SIZE;
}

export function pngScale({ width, height }: SvgSize, pixelRatio: number): number {
  return Math.min(Math.max(MIN_PIXEL_RATIO, pixelRatio), MAX_SIDE_PX / Math.max(width, height));
}

function surfaceColor(): string {
  const probe = document.createElement("span");
  probe.className = "bg-composer";
  document.body.append(probe);
  const color = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return color;
}

function standaloneSvg(svg: string, { width, height }: SvgSize): string {
  const element = new DOMParser().parseFromString(svg, "text/html").querySelector("svg");
  if (!element) throw new Error("no svg");
  element.setAttribute("width", String(width));
  element.setAttribute("height", String(height));
  element.style.maxWidth = "";
  return new XMLSerializer().serializeToString(element);
}

/** Draws an SVG on the surface colour of the current skin. */
export async function svgToPng(svg: string): Promise<Blob> {
  const size = svgSize(svg);
  const image = new Image();
  // Chromium taints a canvas that draws an SVG with a foreignObject from a blob URL, but not from a data URL.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standaloneSvg(svg, size))}`;
  await image.decode();
  const scale = pngScale(size, window.devicePixelRatio);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.fillStyle = surfaceColor();
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((png) => (png ? resolve(png) : reject(new Error("no png"))), "image/png");
  });
}
