// Floating bark text (mw-e09.13): what a creature says as its alert state changes, drawn over its
// head in the HUD layer. Like every HUD widget it never reads sim state: the game projects each
// speaker to the screen every frame, works out how faint the line is at that distance and hands the
// result in as view models (src/game/creatures/barks.ts). One line per speaker; elements are reused
// and only changed values touch the DOM. The layer is an aria-live region, so a screen reader hears
// a bark once, when its line appears.

import { h } from './components/dom';
import { WriteCache, type HudWidget } from './hud';

/** One line over one speaker this frame. */
export interface BarkTextModel {
  /** The speaker (one line each). */
  readonly speaker: number;
  readonly text: string;
  /** Where the line's bottom centre goes in the HUD layer, CSS pixels from its top-left corner. */
  readonly x: number;
  readonly y: number;
  /** 0–1: fainter with distance, and as the line runs out. */
  readonly opacity: number;
}

interface Line {
  readonly element: HTMLElement;
  readonly cache: WriteCache;
}

/** The bark layer. Positions are whole pixels and opacity two decimals, so a still line costs no writes. */
export class BarkText implements HudWidget<readonly BarkTextModel[]> {
  readonly element: HTMLElement;
  readonly #lines = new Map<number, Line>();

  constructor() {
    this.element = h('div', {
      className: 'vb-barks',
      attrs: { 'aria-live': 'polite' },
      data: { testid: 'barks', uiComponent: 'bark-text' },
    });
  }

  update(models: readonly BarkTextModel[]): void {
    const shown = new Set<number>();
    for (const model of models) {
      shown.add(model.speaker);
      let line = this.#lines.get(model.speaker);
      if (line === undefined) {
        const element = h('div', {
          className: 'vb-bark',
          data: { speaker: String(model.speaker) },
        });
        line = { element, cache: new WriteCache() };
        this.#lines.set(model.speaker, line);
        this.element.append(element);
      }
      const { element, cache } = line;
      cache.set('text', model.text, (v) => (element.textContent = v));
      const at = `translate(${String(Math.round(model.x))}px, ${String(Math.round(model.y))}px)`;
      cache.set('at', at, (v) => (element.style.transform = v));
      cache.set('opacity', model.opacity.toFixed(2), (v) => (element.style.opacity = v));
    }
    for (const [speaker, line] of this.#lines) {
      if (shown.has(speaker)) continue;
      line.element.remove();
      this.#lines.delete(speaker);
    }
  }
}
