// Contact sheets and the GIF for the play harness (mw-e33.18). A sheet is a grid of sampled frames,
// each under a label bar with its index, sim time and tick (and any probe values the script asked
// to print), so a reader who can only look at still images can follow the run. The layout and the
// label drawing are plain functions; sharp (already a dev dependency) scales and joins the pixels.
import sharp from 'sharp';

export interface GridSpec {
  columns: number;
  /** Rows a full sheet holds; the last sheet has only the rows it needs. */
  rows: number;
  tileWidth: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SheetLayout {
  width: number;
  height: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  /** The title line across the top. */
  header: Rect;
  tiles: { label: Rect; image: Rect }[];
}

export const GAP = 6;
export const LABEL_HEIGHT = 24;
export const HEADER_HEIGHT = 30;

/** How many sheets `frames` frames need. */
export function sheetCount(frames: number, grid: GridSpec): number {
  return Math.ceil(frames / (grid.columns * grid.rows));
}

/** The frames (by index) that go on sheet `sheet` (from 0). */
export function sheetRange(
  frames: number,
  grid: GridSpec,
  sheet: number,
): { from: number; to: number } {
  const per = grid.columns * grid.rows;
  return { from: sheet * per, to: Math.min(frames, (sheet + 1) * per) };
}

/** Tile `index`'s label bar and image on a sheet: left to right, then down. */
export function tileAt(
  index: number,
  grid: GridSpec,
  tileHeight: number,
): SheetLayout['tiles'][number] {
  const { columns, tileWidth } = grid;
  const x = GAP + (index % columns) * (tileWidth + GAP);
  const y = HEADER_HEIGHT + Math.floor(index / columns) * (LABEL_HEIGHT + tileHeight + GAP);
  return {
    label: { x, y, width: tileWidth, height: LABEL_HEIGHT },
    image: { x, y: y + LABEL_HEIGHT, width: tileWidth, height: tileHeight },
  };
}

/**
 * Where everything goes on a sheet of `count` tiles: ceil(count / columns) rows, full width even
 * when the last row is short, so every sheet of a run with the same row count is the same size.
 */
export function sheetLayout(count: number, grid: GridSpec, aspect: number): SheetLayout {
  const { columns, tileWidth } = grid;
  const tileHeight = Math.round(tileWidth / aspect);
  const rows = Math.ceil(count / columns);
  const cell = LABEL_HEIGHT + tileHeight + GAP;
  const tiles = Array.from({ length: count }, (_, i) => tileAt(i, grid, tileHeight));
  const width = GAP + columns * (tileWidth + GAP);
  return {
    width,
    height: HEADER_HEIGHT + rows * cell,
    rows,
    tileWidth,
    tileHeight,
    header: { x: GAP, y: 0, width: width - 2 * GAP, height: HEADER_HEIGHT },
    tiles,
  };
}

export interface FrameLabel {
  /** The frame's index in the run, from 0. */
  index: number;
  tick: number;
  hz: number;
  /** A snapshot step's label, or probe values: printed after the time. */
  note?: string;
}

/** A tile's label text: `#07 2.40s t144 note`. */
export function labelText(label: FrameLabel): string {
  const time = (label.tick / label.hz).toFixed(2);
  const base = `#${String(label.index).padStart(2, '0')} ${time}s t${String(label.tick)}`;
  return label.note === undefined || label.note === '' ? base : `${base} ${label.note}`;
}

function escapeXml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** Text cut to what fits `width` at `fontSize` in a monospace face (0.6 em a character). */
export function fitText(text: string, width: number, fontSize: number): string {
  const max = Math.max(1, Math.floor((width - 8) / (fontSize * 0.6)));
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

const FONT = 'font-family="Menlo, DejaVu Sans Mono, Consolas, monospace" font-weight="bold"';

/** The sheet's text layer as SVG: the header and a bright label on a dark bar over every tile. */
export function sheetSvg(layout: SheetLayout, header: string, labels: readonly string[]): string {
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(layout.width)}" height="${String(layout.height)}">`,
    `<text x="${String(layout.header.x + 2)}" y="${String(layout.header.y + 21)}" font-size="16" fill="#e8e2d0" ${FONT}>${escapeXml(fitText(header, layout.header.width, 16))}</text>`,
  ];
  layout.tiles.forEach((tile, i) => {
    const { x, y, width, height } = tile.label;
    parts.push(
      `<rect x="${String(x)}" y="${String(y)}" width="${String(width)}" height="${String(height)}" fill="#000000"/>`,
      `<text x="${String(x + 5)}" y="${String(y + 17)}" font-size="15" fill="#ffe066" ${FONT}>${escapeXml(fitText(labels[i] ?? '', width, 15))}</text>`,
    );
  });
  parts.push('</svg>');
  return parts.join('');
}

/** The part of a `width` × `height` frame that `crop` (fractions of the frame) keeps, in pixels. */
export function cropRect(
  frame: { width: number; height: number },
  crop: { x: number; y: number; width: number; height: number },
): Rect {
  const x = Math.min(frame.width - 1, Math.round(crop.x * frame.width));
  const y = Math.min(frame.height - 1, Math.round(crop.y * frame.height));
  return {
    x,
    y,
    width: Math.max(1, Math.min(frame.width - x, Math.round(crop.width * frame.width))),
    height: Math.max(1, Math.min(frame.height - y, Math.round(crop.height * frame.height))),
  };
}

function region(source: Rect): { left: number; top: number; width: number; height: number } {
  return { left: source.x, top: source.y, width: source.width, height: source.height };
}

/**
 * Composites one sheet: `frames` are encoded images (PNG), `labels` their texts, in order; `source`
 * is the part of each frame a tile shows.
 */
export async function composeSheet(
  frames: readonly Buffer[],
  labels: readonly string[],
  header: string,
  grid: GridSpec,
  source: Rect,
): Promise<{ png: Buffer; layout: SheetLayout }> {
  const layout = sheetLayout(frames.length, grid, source.width / source.height);
  const tiles = await Promise.all(
    frames.map(async (frame, i) => {
      const { x, y, width, height } = tileAt(i, grid, layout.tileHeight).image;
      const input = await sharp(frame)
        .extract(region(source))
        .resize(width, height, { fit: 'fill' })
        .png()
        .toBuffer();
      return { input, left: x, top: y };
    }),
  );
  const png = await sharp({
    create: { width: layout.width, height: layout.height, channels: 3, background: '#1b1b1f' },
  })
    .composite([
      ...tiles,
      { input: Buffer.from(sheetSvg(layout, header, labels)), left: 0, top: 0 },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();
  return { png, layout };
}

/** The GIF's label layer: the frame's label on a dark bar along the top. */
export function gifLabelSvg(width: number, text: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="22">` +
    `<rect width="${String(width)}" height="22" fill="#000000" fill-opacity="0.7"/>` +
    `<text x="5" y="16" font-size="14" fill="#ffe066" ${FONT}>${escapeXml(fitText(text, width, 14))}</text></svg>`
  );
}

/**
 * An animated GIF of the sampled frames, each shown for `delaysMs[i]` (GIF timing is in 10 ms
 * steps, 20 ms at least) with its label along the top; loops forever.
 */
export async function composeGif(
  frames: readonly Buffer[],
  labels: readonly string[],
  delaysMs: readonly number[],
  width: number,
  source: Rect,
): Promise<Buffer> {
  const height = Math.round((width * source.height) / source.width);
  const pages = await Promise.all(
    frames.map((frame, i) =>
      sharp(frame)
        .extract(region(source))
        .resize(width, height, { fit: 'fill' })
        .composite([{ input: Buffer.from(gifLabelSvg(width, labels[i] ?? '')), left: 0, top: 0 }])
        .png()
        .toBuffer(),
    ),
  );
  return sharp(pages, { join: { animated: true } })
    .gif({ delay: delaysMs.map((ms) => Math.max(20, Math.round(ms / 10) * 10)), loop: 0 })
    .toBuffer();
}
