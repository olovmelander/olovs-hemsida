import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindHoldConfirm } from './hold-confirm.mjs';

function makeButton() {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  const props = new Map();
  return {
    disabled: false,
    textContent: '',
    classList: {
      add: c => classes.add(c),
      remove: c => classes.delete(c),
      contains: c => classes.has(c),
    },
    style: {
      setProperty: (k, v) => props.set(k, v),
      getPropertyValue: k => props.get(k) ?? '',
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: k => attrs.get(k) ?? null,
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => listeners.get(type)?.delete(fn),
    emit: (type, event = {}) => {
      const ev = { preventDefault: vi.fn(), ...event };
      for (const fn of listeners.get(type) ?? []) fn(ev);
      return ev;
    },
  };
}

describe('bindHoldConfirm', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('requires tapping to arm and then holding full holdMs before calling onConfirm', () => {
    const btn = makeButton();
    const onConfirm = vi.fn();
    bindHoldConfirm(btn, { holdMs: 1200, armMs: 5000, onConfirm });

    expect(btn.textContent).toBe('Ta bort rundan');
    expect(btn.classList.contains('is-armed')).toBe(false);

    // First tap arms the button (never deletes immediately)
    expect(btn.emit('touchstart').preventDefault).not.toHaveBeenCalled();
    btn.emit('click');
    expect(btn.textContent).toBe('Säker? Håll inne');
    expect(btn.classList.contains('is-armed')).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();

    // Quick second tap does NOT delete
    btn.emit('pointerdown', { pointerType: 'touch', pointerId: 1, button: 0 });
    expect(btn.emit('touchstart').preventDefault).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(400);
    btn.emit('pointerup', { pointerType: 'touch', pointerId: 1 });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(btn.classList.contains('is-armed')).toBe(true);
    expect(btn.classList.contains('is-holding')).toBe(false);

    // Full 1200 ms hold confirms deletion and disarms cleanly
    btn.emit('pointerdown', { pointerType: 'touch', pointerId: 2, button: 0 });
    expect(btn.classList.contains('is-holding')).toBe(true);
    vi.advanceTimersByTime(1200);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(btn.classList.contains('is-armed')).toBe(false);
    expect(btn.textContent).toBe('Ta bort rundan');
  });

  it('auto-disarms after armMs and supports keyboard hold', () => {
    const btn = makeButton();
    const onConfirm = vi.fn();
    bindHoldConfirm(btn, { holdMs: 1000, armMs: 4000, onConfirm });

    btn.emit('click');
    expect(btn.classList.contains('is-armed')).toBe(true);
    vi.advanceTimersByTime(4000);
    expect(btn.classList.contains('is-armed')).toBe(false);
    expect(btn.textContent).toBe('Ta bort rundan');

    // Re-arm and confirm via holding Space
    btn.emit('click');
    btn.emit('keydown', { key: ' ', repeat: false });
    vi.advanceTimersByTime(500);
    btn.emit('keyup', { key: ' ' });
    expect(onConfirm).not.toHaveBeenCalled();

    btn.emit('keydown', { key: ' ', repeat: false });
    vi.advanceTimersByTime(1000);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
