import { describe, it, expect } from 'vitest';
import { isCutShort } from './isobmff';
import { decodeImage } from './ops/image-core';

const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 0xffff)];
const box = (type: string, body: number[]) =>
  [...u32(body.length + 8), ...[...type].map((c) => c.charCodeAt(0)), ...body];

/** A HEIC-shaped file: ftyp, meta with an iloc table, then 100 bytes of data. */
function heic({ method = 0, reference = 0 } = {}): Uint8Array {
  const ftyp = box('ftyp', [...'heic'].map((c) => c.charCodeAt(0)));
  const meta = (at: number) => box('meta', [
    0, 0, 0, 0,
    ...box('iloc', [
      1, 0, 0, 0, 0x44, 0x00, ...u16(1),            // version 1, 4-byte offsets and lengths
      ...u16(1), ...u16(method), ...u16(reference), // item 1
      ...u16(2), ...u32(at), ...u32(60), ...u32(at + 60), ...u32(40),
    ]),
  ]);
  const dataAt = ftyp.length + meta(0).length + 8;
  return new Uint8Array([...ftyp, ...meta(dataAt), ...box('mdat', Array(100).fill(7))]);
}

describe('isCutShort', () => {
  it('accepts a whole file, with or without extra bytes after it', () => {
    expect(isCutShort(heic())).toBe(false);
    expect(isCutShort(new Uint8Array([...heic(), 0, 0, 0]))).toBe(false);
  });

  it('spots a file missing its end, even by one byte', () => {
    const whole = heic();
    expect(isCutShort(whole.subarray(0, whole.length - 1))).toBe(true);
    expect(isCutShort(whole.subarray(0, whole.length - 70))).toBe(true);
  });

  it('ignores ranges that are not positions in this file', () => {
    expect(isCutShort(heic({ method: 1 }).subarray(0, -50))).toBe(false);
    expect(isCutShort(heic({ reference: 1 }).subarray(0, -50))).toBe(false);
  });

  it('never throws, wherever the file is cut and whatever it holds', () => {
    const whole = heic();
    for (let n = 0; n <= whole.length; n++) expect(() => isCutShort(whole.slice(0, n))).not.toThrow();
    expect(isCutShort(new TextEncoder().encode('not an image '.repeat(50)))).toBe(false);
  });

  it('stops a cut-off HEIC before it reaches the decoder', async () => {
    await expect(decodeImage(heic().slice(0, -10), 'IMG_1.heic', 'image/heic'))
      .rejects.toMatchObject({ code: 'CORRUPT_INPUT' });
  });
});
