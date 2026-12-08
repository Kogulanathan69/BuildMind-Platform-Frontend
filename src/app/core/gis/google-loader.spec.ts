import { afterEach, describe, expect, it, vi } from 'vitest';
import { googleAuthFailed, loadGoogleMaps, resetGoogleLoader } from './google-loader';

type Win = Record<string, unknown>;
const scripts = () => [...document.querySelectorAll<HTMLScriptElement>('script[data-bm-google]')];

describe('Google Maps loader', () => {
  afterEach(() => {
    scripts().forEach((s) => s.remove());
    delete (window as unknown as Win)['google'];
    resetGoogleLoader();
  });

  it('adds one script however often it is asked, and resolves when Google calls back', async () => {
    const first = loadGoogleMaps('test-key', document);
    const second = loadGoogleMaps('test-key', document);
    expect(scripts()).toHaveLength(1);
    const url = new URL(scripts()[0]!.src);
    expect(url.origin + url.pathname).toBe('https://maps.googleapis.com/maps/api/js');
    expect(url.searchParams.get('key')).toBe('test-key');
    expect(url.searchParams.get('loading')).toBe('async');
    expect(url.searchParams.get('region')).toBe('LK');
    expect(url.searchParams.get('libraries')).toBeNull();
    const sdk = { importLibrary: async () => ({}) };
    (window as unknown as Win)['google'] = { maps: sdk };
    (window as unknown as Record<string, () => void>)[url.searchParams.get('callback')!]!();
    await expect(first).resolves.toBe(sdk);
    await expect(second).resolves.toBe(sdk);
  });

  it('fails without repeating the key, and can be tried again', async () => {
    const failing = loadGoogleMaps('secret-key', document);
    scripts()[0]!.onerror!(new Event('error'));
    await expect(failing).rejects.toThrow('could not be loaded');
    await failing.catch((e: Error) => expect(e.message).not.toContain('secret-key'));
    expect(scripts()).toHaveLength(0);
    void loadGoogleMaps('secret-key', document).catch(() => undefined);
    expect(scripts()).toHaveLength(1);
  });

  it('keeps the single script after a slow load, so a retry never adds a second copy', async () => {
    vi.useFakeTimers();
    try {
      const slow = loadGoogleMaps('test-key', document);
      const settled = expect(slow).rejects.toThrow('could not be loaded');
      await vi.advanceTimersByTimeAsync(16_000);
      await settled;
      const retry = loadGoogleMaps('test-key', document);
      expect(scripts()).toHaveLength(1);
      const sdk = { importLibrary: async () => ({}) };
      (window as unknown as Win)['google'] = { maps: sdk };
      const callback = new URL(scripts()[0]!.src).searchParams.get('callback')!;
      (window as unknown as Record<string, () => void>)[callback]!();
      await expect(retry).resolves.toBe(sdk);
    } finally {
      vi.useRealTimers();
    }
  });

  it('records a refused key reported by Google', () => {
    void loadGoogleMaps('test-key', document).catch(() => undefined);
    expect(googleAuthFailed()).toBe(false);
    (window as unknown as Record<string, () => void>)['gm_authFailure']!();
    expect(googleAuthFailed()).toBe(true);
  });
});
