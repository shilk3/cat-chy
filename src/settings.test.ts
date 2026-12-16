import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settings';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});

describe('settings', () => {
  it('defaults to Normal cats (the middle speed) and no fog', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.speed).toBe('normal');
  });

  it('upgrades old saved settings: fog on becomes Spotlight, speed resets to the new default', () => {
    store.set('catchy.settings.v1', JSON.stringify({ cats: 3, speed: 'normal', size: 'large', fog: true }));
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, cats: 3, size: 'large', fog: 'spotlight' });
  });

  it('renames v2 speeds without changing how fast the cats actually are', () => {
    store.set('catchy.settings.v2', JSON.stringify({ cats: 1, speed: 'slower', size: 'small', fog: 'classic', movement: 'run' }));
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, cats: 1, speed: 'slow', size: 'small', fog: 'classic' });
    store.set('catchy.settings.v2', JSON.stringify({ speed: 'fast' }));
    expect(loadSettings().speed).toBe('fastest');
  });

  it('round-trips new settings', () => {
    const s = { ...DEFAULT_SETTINGS, speed: 'slowest' as const, fog: 'classic' as const };
    saveSettings(s);
    expect(loadSettings()).toEqual(s);
  });
});
