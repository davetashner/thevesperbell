// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { BarkText } from './bark-text';

const lines = (barks: BarkText) =>
  [...barks.element.querySelectorAll<HTMLElement>('.vb-bark')].map((el) => ({
    speaker: el.dataset['speaker'],
    text: el.textContent,
    at: el.style.transform,
    opacity: el.style.opacity,
  }));

describe('BarkText (mw-e09.13)', () => {
  it('starts empty and shows one line over each speaker, faded as told', () => {
    const barks = new BarkText();
    expect(barks.element.getAttribute('aria-live')).toBe('polite');
    expect(lines(barks)).toEqual([]);
    barks.update([
      { speaker: 4, text: "Who's there?", x: 100.4, y: 50.6, opacity: 1 },
      { speaker: 9, text: 'Must be rats.', x: 300, y: 80, opacity: 0.254 },
    ]);
    expect(lines(barks)).toEqual([
      { speaker: '4', text: "Who's there?", at: 'translate(100px, 51px)', opacity: '1.00' },
      { speaker: '9', text: 'Must be rats.', at: 'translate(300px, 80px)', opacity: '0.25' },
    ]);
  });

  it('follows a speaker, takes its new line, and drops lines that are over', () => {
    const barks = new BarkText();
    barks.update([
      { speaker: 4, text: "Who's there?", x: 100, y: 50, opacity: 1 },
      { speaker: 9, text: 'Hm.', x: 10, y: 10, opacity: 1 },
    ]);
    const first = barks.element.querySelector('[data-speaker="4"]');
    barks.update([{ speaker: 4, text: 'Must be rats.', x: 120, y: 48, opacity: 0.5 }]);
    expect(lines(barks)).toEqual([
      { speaker: '4', text: 'Must be rats.', at: 'translate(120px, 48px)', opacity: '0.50' },
    ]);
    // The speaker's element is reused, not rebuilt.
    expect(barks.element.querySelector('[data-speaker="4"]')).toBe(first);
    barks.update([]);
    expect(lines(barks)).toEqual([]);
    // A speaker that barks again later gets a fresh line.
    barks.update([{ speaker: 4, text: 'Hm.', x: 1, y: 2, opacity: 1 }]);
    expect(lines(barks)).toHaveLength(1);
  });

  it('writes nothing while the rounded values stay the same', () => {
    const barks = new BarkText();
    barks.update([{ speaker: 4, text: 'Hm.', x: 10, y: 10, opacity: 0.5 }]);
    const el = barks.element.querySelector<HTMLElement>('.vb-bark');
    if (el === null) throw new Error('no line');
    el.style.transform = 'sentinel';
    el.style.opacity = '0.9';
    barks.update([{ speaker: 4, text: 'Hm.', x: 10.2, y: 9.8, opacity: 0.501 }]);
    expect(el.style.transform).toBe('sentinel');
    expect(el.style.opacity).toBe('0.9');
  });
});
