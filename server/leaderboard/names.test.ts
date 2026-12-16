import { describe, expect, it } from 'vitest';
import { cleanName } from './names';

describe('leaderboard names', () => {
  it('accepts ordinary nicknames, tidying spaces', () => {
    expect(cleanName('Mia')).toBe('Mia');
    expect(cleanName('  Cheese  Fan 7 ')).toBe('Cheese Fan 7');
    expect(cleanName('Squeaky2026')).toBe('Squeaky2026');
  });

  it('rejects empty, too long, or odd characters', () => {
    expect(cleanName('')).toBeNull();
    expect(cleanName('   ')).toBeNull();
    expect(cleanName('ThisNameIsTooLong')).toBeNull();
    expect(cleanName('<script>')).toBeNull();
    expect(cleanName('emoji 🐭')).toBeNull();
    expect(cleanName(42)).toBeNull();
  });

  it('rejects rude words, including letter swaps and stretching', () => {
    for (const bad of ['sh1t', 'B1TCH', 'fuuuck', 'a55 hat', 'P00P', 'kkk', 'Big Butt']) expect(cleanName(bad)).toBeNull();
  });

  it('does not block ordinary words that contain a short rude one', () => {
    for (const ok of ['Class Act', 'Hello', 'Titan', 'Shoe', 'Speedy', 'Button', 'Scrap Cat', 'Diego', 'Squeaky', 'Kiki'])
      expect(cleanName(ok)).toBe(ok);
  });
});
