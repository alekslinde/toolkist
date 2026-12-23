import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(import.meta.dirname, '../..');
const layout = readFileSync(join(ROOT, 'src/layouts/MainLayout.astro'), 'utf8');

describe('social preview image', () => {
  it('exists for every address the layout names, at the size it declares', () => {
    const paths = [...layout.matchAll(/content="https:\/\/toolkist\.app(\/[^"]+\.png)"/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(0);
    for (const p of new Set(paths)) {
      const file = join(ROOT, 'public', p);
      expect(existsSync(file), p).toBe(true);
      const png = readFileSync(file);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    }
  });
});
