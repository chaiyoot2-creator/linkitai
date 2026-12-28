import { describe, expect, it, vi } from 'vitest';
import { hashCacheKey, SentenceLRUCache } from '../src/cache.js';

describe('SentenceLRUCache & hashing', () => {
  it('produces deterministic cache keys', () => {
    const k1 = hashCacheKey(['gemini', 'model', 'th', 'hello']);
    const k2 = hashCacheKey(['gemini', 'model', 'th', 'hello']);
    const k3 = hashCacheKey(['gemini', 'model', 'en', 'hello']);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });

  it('evicts least-recently-used entry when over capacity', () => {
    const cache = new SentenceLRUCache<string>(2, 10_000);
    cache.set('a', '1');
    cache.set('b', '2');
    // Touch 'a' so 'b' becomes LRU
    expect(cache.get('a')).toBe('1');
    cache.set('c', '3');

    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe('1');
    expect(cache.get('c')).toBe('3');
  });

  it('expires entries after TTL', () => {
    vi.useFakeTimers();
    const cache = new SentenceLRUCache<string>(5, 1000);
    cache.set('k', 'v');
    vi.advanceTimersByTime(1500);
    expect(cache.get('k')).toBeUndefined();
    vi.useRealTimers();
  });
});
