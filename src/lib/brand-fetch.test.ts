// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const PAGE = `<html>${'x'.repeat(200)}</html>`;
const hostOf = (url: string) => new URL(url).host;
let calls: string[];
let sent: string[];

/** Fresh module per test: it remembers which proxies are down. */
async function load(respond: (url: string) => Response | Error) {
  vi.resetModules();
  calls = [];
  sent = [];
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(hostOf(url));
    sent.push(url);
    const r = respond(url);
    if (r instanceof Error) throw r;
    return r;
  });
  return import('./brand-extract.js');
}

describe('fetching a page for Brand Assets', () => {
  beforeEach(() => { calls = []; });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('asks the site first and tells no proxy when that works', async () => {
    const { fetchPage } = await load(() => new Response(PAGE));
    expect(await fetchPage('https://acme.test/')).toBe(PAGE);
    expect(calls).toEqual(['acme.test']);
  });

  it('uses Jina Reader when the site refuses, without passing on a login or fragment', async () => {
    const { fetchPage } = await load((u) =>
      hostOf(u) === 'acme.test' ? new TypeError('CORS') : new Response(PAGE));
    expect(await fetchPage('https://me:pw@acme.test/a?b=1#tok')).toBe(PAGE);
    expect(calls).toEqual(['acme.test', 'r.jina.ai']);
    expect(sent[1]).toBe('https://r.jina.ai/https://acme.test/a?b=1');
  });

  it('fetches a shared stylesheet once, but retries a failed one', async () => {
    let up = false;
    const { fetchCSSText } = await load(() => (up ? new Response('a{}') : new Response('', { status: 404 })));
    expect(await fetchCSSText('/a.css', 'https://acme.test/')).toBe('');
    up = true;
    expect(await fetchCSSText('/a.css', 'https://acme.test/')).toBe('a{}');
    calls = [];
    expect(await fetchCSSText('/a.css', 'https://acme.test/other')).toBe('a{}');
    expect(calls).toEqual([]);
  });

  it('falls back to a proxy and unwraps its JSON', async () => {
    const { fetchPage } = await load((u) =>
      !hostOf(u).startsWith('api.') ? new TypeError('CORS') : new Response(JSON.stringify({ contents: PAGE })));
    expect(await fetchPage('https://acme.test/')).toBe(PAGE);
  });

  it('points to the page source when everything is down, and stops retrying dead proxies', async () => {
    const { fetchPage, fetchCSSText } = await load((u) =>
      hostOf(u) === 'acme.test' ? new TypeError('CORS') : new Response('', { status: 522 }));
    await expect(fetchPage('https://acme.test/')).rejects.toThrow(/page source/);
    expect(calls).toEqual(['acme.test', 'r.jina.ai', 'api.allorigins.win', 'api.codetabs.com']);
    calls = [];
    expect(await fetchCSSText('/a.css', 'https://acme.test/')).toBe('');
    expect(calls).toEqual(['acme.test']);
  });
});

describe('pageAddressFrom', () => {
  const parse = (h: string) => new DOMParser().parseFromString(h, 'text/html');

  it('reads the canonical link, then og:url', async () => {
    const { pageAddressFrom } = await load(() => new Response(''));
    expect(pageAddressFrom(parse('<link rel="canonical" href="https://a.test/x">'))).toBe('https://a.test/x');
    expect(pageAddressFrom(parse('<link rel="canonical" href="/x"><meta property="og:url" content="https://b.test/">'))).toBe('https://b.test/');
    expect(pageAddressFrom(parse('<p>nothing</p>'))).toBe('');
  });
});
