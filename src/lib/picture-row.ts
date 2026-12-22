export interface PictureSize { width: number; height: number }

export interface PictureLayout {
  height: number;
  /** One per picture that is drawn; the rest stay behind the last one. */
  widths: number[];
  /** Pictures the last tile stands for, itself included; 0 when all are drawn. */
  folded: number;
}

export const PICTURE_GAP = 6;
const MAX_HEIGHT = 192;
const MIN_HEIGHT = 64;
const MAX_TILES_WHEN_FOLDED = 3;
const SINGLE_MAX: PictureSize = { width: 560, height: 200 };
/** A picture's proportions until it has loaded. */
const UNKNOWN: PictureSize = { width: 800, height: 600 };

const ratio = ({ width, height }: PictureSize) => width / height;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function singlePicture(size: PictureSize, available: number): PictureLayout {
  const scale = Math.min(1, SINGLE_MAX.width / size.width, SINGLE_MAX.height / size.height, available / size.width);
  return { height: Math.max(1, Math.round(size.height * scale)), widths: [Math.max(1, Math.round(size.width * scale))], folded: 0 };
}

/** One row of pictures in their own proportions, all of one height: what does not fit is counted on the last tile. */
export function layoutPictures(pictures: readonly (PictureSize | null)[], available: number): PictureLayout {
  const sizes = pictures.map((size) => size ?? UNKNOWN);
  if (sizes.length === 1) return singlePicture(sizes[0]!, available);
  const row = (count: number) => {
    const shown = sizes.slice(0, count);
    const ceiling = Math.min(...shown.map(({ height }) => Math.min(Math.max(height, MIN_HEIGHT), MAX_HEIGHT)));
    const fitted = (available - PICTURE_GAP * (count - 1)) / sum(shown.map(ratio));
    return { ceiling, fitted };
  };
  const draw = (count: number, height: number): PictureLayout => ({
    height: Math.floor(height),
    widths: sizes.slice(0, count).map((size) => Math.min(available, Math.floor(Math.floor(height) * ratio(size)))),
    folded: count < sizes.length ? sizes.length - count + 1 : 0,
  });
  const all = row(sizes.length);
  if (all.fitted >= all.ceiling) return draw(sizes.length, all.ceiling);
  for (let count = Math.min(MAX_TILES_WHEN_FOLDED, sizes.length); count > 1; count--) {
    const { ceiling, fitted } = row(count);
    if (fitted >= MIN_HEIGHT) return draw(count, Math.min(ceiling, fitted));
  }
  return draw(1, row(1).ceiling);
}
