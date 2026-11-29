import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  composeGif,
  composeSheet,
  cropRect,
  fitText,
  GAP,
  gifLabelSvg,
  HEADER_HEIGHT,
  LABEL_HEIGHT,
  labelText,
  sheetCount,
  sheetLayout,
  sheetRange,
  sheetSvg,
  tileAt,
} from './sheet';

const grid = { columns: 4, rows: 3, tileWidth: 160 };
const FULL = { x: 0, y: 0, width: 64, height: 36 };

function frame(colour: string): Promise<Buffer> {
  return sharp({ create: { width: 64, height: 36, channels: 3, background: colour } })
    .png()
    .toBuffer();
}

describe('contact sheet layout', () => {
  it('AC-2: N frames in a grid make ceil(N / columns) rows and a size that depends only on the spec', () => {
    for (const count of [1, 4, 5, 8, 9, 12]) {
      const layout = sheetLayout(count, grid, 16 / 9);
      const rows = Math.ceil(count / 4);
      expect(layout.rows, String(count)).toBe(rows);
      expect(layout.tiles).toHaveLength(count);
      expect(layout.width).toBe(GAP + 4 * (160 + GAP));
      expect(layout.height).toBe(HEADER_HEIGHT + rows * (LABEL_HEIGHT + 90 + GAP));
      expect(layout).toEqual(sheetLayout(count, grid, 16 / 9));
    }
  });

  it('AC-2: tiles run left to right, top to bottom, each under its own label bar, none overlapping', () => {
    const { tiles, width, height } = sheetLayout(6, grid, 16 / 9);
    expect(tiles[0]).toEqual({
      label: { x: GAP, y: HEADER_HEIGHT, width: 160, height: LABEL_HEIGHT },
      image: { x: GAP, y: HEADER_HEIGHT + LABEL_HEIGHT, width: 160, height: 90 },
    });
    expect(tiles[1]?.image.x).toBe(GAP + 160 + GAP);
    expect(tiles[4]?.image).toEqual({
      x: GAP,
      y: HEADER_HEIGHT + (LABEL_HEIGHT + 90 + GAP) + LABEL_HEIGHT,
      width: 160,
      height: 90,
    });
    for (const tile of tiles) {
      expect(tile.label.y + tile.label.height).toBe(tile.image.y);
      expect(tile.image.x + tile.image.width).toBeLessThanOrEqual(width);
      expect(tile.image.y + tile.image.height).toBeLessThanOrEqual(height);
    }
  });

  it('splits a run into sheets of columns × rows frames', () => {
    expect(sheetCount(0, grid)).toBe(0);
    expect(sheetCount(12, grid)).toBe(1);
    expect(sheetCount(13, grid)).toBe(2);
    expect(sheetRange(30, grid, 0)).toEqual({ from: 0, to: 12 });
    expect(sheetRange(30, grid, 2)).toEqual({ from: 24, to: 30 });
  });

  it('turns a crop in fractions into pixels inside the frame', () => {
    const size = { width: 1280, height: 720 };
    expect(cropRect(size, { x: 0, y: 0, width: 1, height: 1 })).toEqual({
      x: 0,
      y: 0,
      width: 1280,
      height: 720,
    });
    expect(cropRect(size, { x: 0.2, y: 0.3, width: 0.6, height: 0.6 })).toEqual({
      x: 256,
      y: 216,
      width: 768,
      height: 432,
    });
    expect(cropRect(size, { x: 1, y: 1, width: 0.0001, height: 0.0001 })).toEqual({
      x: 1279,
      y: 719,
      width: 1,
      height: 1,
    });
  });
});

describe('labels', () => {
  it('AC-2: a label carries the frame index, the sim time in seconds, the tick and the note', () => {
    expect(labelText({ index: 7, tick: 144, hz: 60 })).toBe('#07 2.40s t144');
    expect(labelText({ index: 0, tick: 0, hz: 60, note: '' })).toBe('#00 0.00s t0');
    expect(labelText({ index: 12, tick: 90, hz: 60, note: 'stamina=4' })).toBe(
      '#12 1.50s t90 stamina=4',
    );
  });

  it('cuts text that would not fit its bar', () => {
    expect(fitText('short', 200, 15)).toBe('short');
    expect(fitText('a much longer label than the tile is wide', 160, 15)).toBe('a much longer l…');
    expect(fitText('abc', 4, 15)).toBe('…');
  });

  it('AC-2: the sheet text layer has the header and every tile’s label, escaped, at the tile’s place', () => {
    const layout = sheetLayout(3, grid, 16 / 9);
    const svg = sheetSvg(layout, 'testbed · a<b & c>d', ['#00 0.00s t0', '#01 0.10s t6']);
    expect(svg).toContain(`width="${String(layout.width)}" height="${String(layout.height)}"`);
    expect(svg).toContain('testbed · a&lt;b &amp; c&gt;d');
    expect(svg).toContain(`<text x="${String(GAP + 5)}" y="${String(HEADER_HEIGHT + 17)}"`);
    expect(svg).toContain('>#00 0.00s t0</text>');
    expect(svg).toContain('>#01 0.10s t6</text>');
    // One dark bar per tile, with or without a label.
    expect(svg.match(/<rect /g)).toHaveLength(3);
    expect(gifLabelSvg(320, '#01 <x>')).toContain('>#01 &lt;x&gt;</text>');
  });
});

describe('compositing', () => {
  it('AC-2: the sheet PNG is exactly the layout’s size, with each frame in its tile', async () => {
    const frames = await Promise.all(
      ['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#ffff00'].map(frame),
    );
    const labels = frames.map((_, i) => labelText({ index: i, tick: i * 6, hz: 60 }));
    const { png, layout } = await composeSheet(frames, labels, 'header', grid, FULL);
    const again = await composeSheet(frames, labels, 'header', grid, FULL);
    const meta = await sharp(png).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['png', layout.width, layout.height]);
    expect(layout.rows).toBe(2);
    expect(again.layout).toEqual(layout);
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number): number[] => {
      const at = (y * info.width + x) * info.channels;
      return [...data.subarray(at, at + 3)];
    };
    const middle = (i: number): number[] => {
      const { x, y, width, height } = tileAt(i, grid, layout.tileHeight).image;
      return pixel(x + width / 2, y + height / 2);
    };
    expect(middle(0)).toEqual([255, 0, 0]);
    expect(middle(2)).toEqual([0, 0, 255]);
    expect(middle(4)).toEqual([255, 255, 0]);
    // The label bar above a tile is dark.
    const bar = tileAt(1, grid, layout.tileHeight).label;
    expect(pixel(bar.x + bar.width - 2, bar.y + 2)).toEqual([0, 0, 0]);
  });

  it('a crop shows only that part of each frame', async () => {
    const half = await sharp({
      create: { width: 64, height: 36, channels: 3, background: '#ff0000' },
    })
      .composite([
        {
          input: await sharp({
            create: { width: 32, height: 36, channels: 3, background: '#0000ff' },
          })
            .png()
            .toBuffer(),
          left: 32,
          top: 0,
        },
      ])
      .png()
      .toBuffer();
    const { png, layout } = await composeSheet([half], [], 'h', grid, {
      x: 32,
      y: 0,
      width: 32,
      height: 36,
    });
    expect(layout.tileHeight).toBe(180);
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const { x, y } = tileAt(0, grid, layout.tileHeight).image;
    const at = ((y + 90) * info.width + x + 10) * info.channels;
    expect([...data.subarray(at, at + 3)]).toEqual([0, 0, 255]);
  });

  it('the GIF has one page per frame, shown for its delay, and loops', async () => {
    const frames = await Promise.all(['#ff0000', '#00ff00', '#0000ff'].map(frame));
    const gif = await composeGif(frames, ['#00', '#01'], [200, 4, 1000], 128, FULL);
    const meta = await sharp(gif, { animated: true }).metadata();
    expect(meta.format).toBe('gif');
    expect(meta.pages).toBe(3);
    expect([meta.width, meta.pageHeight]).toEqual([128, 72]);
    expect(meta.delay).toEqual([200, 20, 1000]);
    expect(meta.loop).toBe(0);
  });
});
