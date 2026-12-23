import { readFileSync } from 'fs';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countClick, countPageView, hasOptedOut, reportError, setOptOut } from './telemetry';

const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
const beacon = vi.fn(() => true);

function stubBrowser(nav: object = {}, storage?: object) {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', storage ?? {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal('navigator', { userAgent: '', sendBeacon: beacon, ...nav });
  vi.stubGlobal('fetch', fetchMock);
}

function sendEverything() {
  countPageView('/tools/pdf-compress/');
  countClick('gh');
  reportError('pdf-compress', 'UNKNOWN');
}

beforeEach(() => {
  fetchMock.mockClear();
  beacon.mockClear();
  stubBrowser();
});
afterEach(() => vi.unstubAllGlobals());

describe('usage counts', () => {
  it('counts tool pages with and without the trailing slash, and no others', () => {
    for (const p of ['/tools/pdf-compress/', '/tools/pdf-compress', '/legal/', '/']) countPageView(p);
    expect(fetchMock.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
      '/pv?s=pdf-compress', '/pv?s=pdf-compress',
    ]);
  });
});

describe('opt-out', () => {
  it('stops page views, clicks and error events, and can be undone', () => {
    expect(setOptOut(true)).toBe(true);
    sendEverything();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();

    setOptOut(false);
    sendEverything();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(beacon).toHaveBeenCalledTimes(1);
  });

  it.each([{ doNotTrack: '1' }, { globalPrivacyControl: true }])('honours %o', (nav) => {
    stubBrowser(nav);
    sendEverything();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
  });

  it('says so when the choice could not be saved', () => {
    const blocked = () => { throw new Error('blocked'); };
    stubBrowser({}, { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(setOptOut(true)).toBe(false);
    expect(hasOptedOut()).toBe(false);
  });

  it('is the only route to the page-view counter', () => {
    // A direct request from the layout would bypass the visitor's choice.
    const layout = readFileSync(join(import.meta.dirname, '../layouts/MainLayout.astro'), 'utf8');
    expect(layout).not.toMatch(/fetch\(/);
    expect(layout).toContain('countPageView(');
  });
});
