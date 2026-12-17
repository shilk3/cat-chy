import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, fasterSpeed, loadSettings, saveSettings, scoreBlock } from './settings';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});

describe('settings', () => {
  it('defaults to Normal cats (the middle speed) and Spotlight fog', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.speed).toBe('normal');
    expect(DEFAULT_SETTINGS.fog).toBe('spotlight');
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

describe('points leaderboard rules', () => {
  it('sends big slow-cat scores back for faster cats', () => {
    expect(scoreBlock(1500, 'slowest', 2)).toBe(null);
    expect(scoreBlock(2001, 'slowest', 2)).toBe('too slow');
    expect(scoreBlock(3999, 'slow', 1)).toBe(null);
    expect(scoreBlock(4001, 'slow', 1)).toBe('too slow');
    expect(scoreBlock(99999, 'normal', 1)).toBe(null);
    expect(scoreBlock(0, 'normal', 2)).toBe('no score');
    expect(scoreBlock(100, 'normal', 0)).toBe('no cats');
    expect(fasterSpeed('slowest')).toBe('slow');
    expect(fasterSpeed('fastest')).toBe('fastest');
  });
});

describe('mouse holes setting', () => {
  it('upgrades the old on/off switch', () => {
    store.set('catchy.settings.v3', JSON.stringify({ ...DEFAULT_SETTINGS, holes: true }));
    expect(loadSettings().holes).toBe('some');
    store.set('catchy.settings.v3', JSON.stringify({ ...DEFAULT_SETTINGS, holes: false }));
    expect(loadSettings().holes).toBe('off');
    store.set('catchy.settings.v3', JSON.stringify({ ...DEFAULT_SETTINGS, holes: 'lots' }));
    expect(loadSettings().holes).toBe('lots');
  });
});
