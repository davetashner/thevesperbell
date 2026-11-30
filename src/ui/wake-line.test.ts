// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { WAKE_LINE_MS, WakeLine } from './wake-line';

describe('the wake line (mw-e42.5)', () => {
  it('is hidden until shown, says its text as a polite status, and goes when its time is up', () => {
    const line = new WakeLine();
    expect(line.element.hidden).toBe(true);
    expect(line.shown).toBe(false);
    line.frame(0);
    line.show('You wake beside the lamp.', 1000);
    expect(line.shown).toBe(true);
    expect(line.element.hidden).toBe(false);
    expect(line.element.textContent).toBe('You wake beside the lamp.');
    expect(line.element.getAttribute('role')).toBe('status');
    expect(line.element.dataset['testid']).toBe('wake-line');
    line.frame(1000 + WAKE_LINE_MS - 1);
    expect(line.element.hidden).toBe(false);
    line.frame(1000 + WAKE_LINE_MS);
    expect(line.element.hidden).toBe(true);
    expect(line.shown).toBe(false);
  });

  it('a second line replaces the first and starts its time again', () => {
    const line = new WakeLine();
    line.show('one', 0);
    line.show('two', 5000);
    line.frame(WAKE_LINE_MS);
    expect(line.element.textContent).toBe('two');
    expect(line.shown).toBe(true);
  });
});
