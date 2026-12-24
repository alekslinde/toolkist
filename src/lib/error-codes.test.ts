import { describe, expect, it } from 'vitest';
import { OpError } from './ops/types';
import { codeOf } from './telemetry';

describe('codeOf', () => {
  it('keeps the code a tool threw instead of reporting UNKNOWN', () => {
    expect(codeOf(new OpError('IMAGE_DECODE_FAIL', 'message'))).toBe('IMAGE_DECODE_FAIL');
    expect(codeOf(new OpError('HEIC_DECODE_FAIL'))).toBe('HEIC_DECODE_FAIL');
  });

  it('separates running out of memory from everything unrecognised', () => {
    expect(codeOf(new RangeError('Invalid array length'))).toBe('OUT_OF_MEMORY');
    expect(codeOf(new Error('photo.jpg'))).toBe('UNKNOWN');
    expect(codeOf({ code: 'IMAGE_DECODE_FAIL' })).toBe('UNKNOWN');
  });
});
