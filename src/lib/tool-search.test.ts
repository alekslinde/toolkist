import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';
import { tools } from '@/data/tools';
import { searchTools } from './tool-search';

const data = tools.map((t) => ({
  title: t.title, href: `/tools/${t.slug}`, tags: t.tags.join(' '), description: t.description,
}));
const top = (q: string) => searchTools(data, q)[0]?.href.replace('/tools/', '');

describe('searchTools', () => {
  it.each([
    ['compress pdf', 'pdf-compress'],
    ['shrink pdf', 'pdf-compress'],
    ['merge pdf', 'pdf-organiser'],
    ['compress image', 'image-compress'],
    ['jpg to png', 'image-convert'],
    ['heic to jpg', 'image-convert'],
    ['pdf to jpg', 'pdf-convert'],
    ['minify css', 'code-minifier'],
    ['brand colours', 'brand-assets'],
    ['favicon', 'ico-generator'],
    ['guid', 'uuid-generator'],
    ['diff', 'file-diff'],
  ])('puts the right tool first for "%s"', (q, slug) => {
    expect(top(q)).toBe(slug);
  });

  it('falls back to the nearest tools when no tool matches every word', () => {
    expect(searchTools(data, 'split pdf').every((t) => /pdf/i.test(t.title + t.tags + t.description))).toBe(true);
    expect(searchTools(data, 'split pdf').length).toBeGreaterThan(0);
  });

  it('returns nothing for blank or unrelated queries', () => {
    expect(searchTools(data, '   ')).toEqual([]);
    expect(searchTools(data, 'zzzz')).toEqual([]);
  });

  it('never suggests a search on the home page that finds nothing', () => {
    const src = readFileSync(join(import.meta.dirname, '../pages/index.astro'), 'utf8');
    const suggested = [...src.matchAll(/'Try "([^"]+)"/g)].map((m) => m[1]);
    expect(suggested.length).toBeGreaterThan(0);
    for (const q of suggested) expect(searchTools(data, q), q).not.toEqual([]);
  });
});

describe('page-view tracking', () => {
  it('matches tool URLs with and without the trailing slash', () => {
    const src = readFileSync(join(import.meta.dirname, '../layouts/MainLayout.astro'), 'utf8');
    const literal = src.match(/pathname\.match\(\/(.+)\/\);/)?.[1];
    expect(literal).toBeTruthy();
    const re = new RegExp(literal!);
    expect('/tools/pdf-compress/'.match(re)?.[1]).toBe('pdf-compress');
    expect('/tools/pdf-compress'.match(re)?.[1]).toBe('pdf-compress');
    expect('/legal/'.match(re)).toBeNull();
  });
});
