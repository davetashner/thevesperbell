// The wake line (mw-e42.5): the line a respawn rule shows when the player wakes after a death with
// the world kept ("You wake beside the lamp…"). A HUD widget: it takes no focus, never pauses play
// and never reads game state. It shows over the upper part of the screen for WAKE_LINE_MS from the
// moment it is given, on the draw clock the game passes in (`nowMs`), so tests step it without wall
// time. A polite live region, so a screen reader says it once.

import { h } from './components/dom';

/** How long the line stays, ms on the draw clock. */
export const WAKE_LINE_MS = 9000;

/** The wake line; put its element in `ui.hud`. */
export class WakeLine {
  readonly element: HTMLElement;
  #until: number | undefined;

  constructor() {
    this.element = h('p', {
      className: 'vb-wake-line vb-panel',
      attrs: { role: 'status', 'aria-live': 'polite', hidden: '' },
      data: { testid: 'wake-line', uiComponent: 'wake-line' },
    });
    // Inline, so the line needs no stylesheet entry: centred, a third of the way down.
    Object.assign(this.element.style, {
      position: 'absolute',
      left: '50%',
      top: '22%',
      transform: 'translateX(-50%)',
      maxWidth: '34em',
      margin: '0',
      textAlign: 'center',
      pointerEvents: 'none',
    });
  }

  /** Whether the line is showing. */
  get shown(): boolean {
    return this.#until !== undefined;
  }

  /** Shows `text` from `nowMs` (replacing a line already showing). */
  show(text: string, nowMs: number): void {
    this.element.textContent = text;
    this.element.hidden = false;
    this.#until = nowMs + WAKE_LINE_MS;
  }

  /** Each drawn frame: takes the line down once its time is up. */
  frame(nowMs: number): void {
    if (this.#until === undefined || nowMs < this.#until) return;
    this.#until = undefined;
    this.element.hidden = true;
  }
}
