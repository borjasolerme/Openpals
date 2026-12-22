interface Pixels { width: number; height: number; data: Uint8ClampedArray }
export interface DetectedBox { left: number; top: number; width: number; height: number }

const COLOR_DISTANCE = 42;
const SMALLEST_SHARE = 0.002;
const LARGEST_SHARE = 0.6;

/** The box around the pixels of about one colour that join up with `from`, unless they are a speck or most of the picture. */
export function detectObject({ width, height, data }: Pixels, from: { x: number; y: number }): DetectedBox | null {
  if (from.x < 0 || from.y < 0 || from.x >= width || from.y >= height) return null;
  const start = from.y * width + from.x;
  const [red, green, blue] = [data[start * 4]!, data[start * 4 + 1]!, data[start * 4 + 2]!];
  const alike = (pixel: number) => Math.hypot(data[pixel * 4]! - red, data[pixel * 4 + 1]! - green, data[pixel * 4 + 2]! - blue) <= COLOR_DISTANCE;
  const seen = new Uint8Array(width * height);
  const queue = [start];
  seen[start] = 1;
  let left = from.x, right = from.x, top = from.y, bottom = from.y, count = 0;
  const visit = (pixel: number) => {
    if (seen[pixel] || !alike(pixel)) return;
    seen[pixel] = 1;
    queue.push(pixel);
  };
  for (let pixel = queue.pop(); pixel !== undefined; pixel = queue.pop()) {
    const x = pixel % width, y = Math.floor(pixel / width);
    count += 1;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    if (x > 0) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (y > 0) visit(pixel - width);
    if (y < height - 1) visit(pixel + width);
  }
  const share = count / (width * height);
  return share < SMALLEST_SHARE || share > LARGEST_SHARE ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}
