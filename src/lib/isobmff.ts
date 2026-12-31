/**
 * Reading ISO Base Media File Format containers (HEIC, HEIF, AVIF): a tree of
 * boxes, [size:4][type:4][…]. A `meta` box lists the items in the file, and its
 * `iloc` table says where each item's bytes are.
 */

export interface Box { type: string; start: number; contentStart: number; end: number; }

// Read one box header at `off`. Handles 64-bit sizes (size === 1) and
// size === 0 ("to end of file").
export function readBoxHeader(bytes: Uint8Array, off: number, limit = bytes.length): Box | null {
  if (off + 8 > limit) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let size = dv.getUint32(off);
  const type = typeOf(bytes, off + 4);
  let contentStart = off + 8;
  if (size === 1) {
    if (off + 16 > limit) return null;
    const hi = dv.getUint32(off + 8), lo = dv.getUint32(off + 12);
    size = hi * 2 ** 32 + lo;
    contentStart = off + 16;
  } else if (size === 0) {
    size = limit - off;
  }
  const end = off + size;
  if (end > limit || end <= off) return null;
  return { type, start: off, contentStart, end };
}

// Scan sibling boxes in [start, end) for the first one of `type`.
export function findBox(bytes: Uint8Array, start: number, end: number, type: string): Box | null {
  let off = start;
  while (off + 8 <= end) {
    const box = readBoxHeader(bytes, off, end);
    if (!box) return null;
    if (box.type === type) return box;
    off = box.end;
  }
  return null;
}

// infe (item info entry) FullBox: version/flags(4), then for versions ≥ 2:
//   v2: item_id(2) protection_index(2) item_type(4)
//   v3: item_id(4) protection_index(2) item_type(4)
// Returns the item_id and 4-char item type.
export function infeItemInfo(bytes: Uint8Array, box: Box): { itemId: number; type: string } | null {
  const version = bytes[box.contentStart];
  if (version < 2) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const p = box.contentStart + 4; // past version+flags
  const idSize = version === 2 ? 2 : 4;
  const itemId = version === 2 ? dv.getUint16(p) : dv.getUint32(p);
  const typeOff = p + idSize + 2; // + protection_index(2)
  if (typeOff + 4 > box.end) return null;
  return { itemId, type: typeOf(bytes, typeOff) };
}

export interface ItemExtent {
  itemId: number;
  start: number;
  end: number;
  /** Whether start and end are positions in this file. They can instead be
   *  relative to another box, or to another file. */
  inFile: boolean;
}

/** Every item byte range listed in the meta box's iloc table. */
export function itemExtents(bytes: Uint8Array, meta: Box): ItemExtent[] {
  const found: ItemExtent[] = [];
  const iloc = findBox(bytes, meta.contentStart + 4, meta.end, 'iloc');
  if (!iloc || iloc.contentStart + 8 > iloc.end) return found;

  let p = iloc.contentStart;
  const readN = (n: number): number => {
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 256 + (bytes[p + i] ?? 0);
    p += n;
    return v;
  };

  const version = readN(1);
  p += 3; // flags
  const sizes = readN(2);
  const offsetSize = (sizes >> 12) & 0xf;
  const lengthSize = (sizes >> 8) & 0xf;
  const baseOffsetSize = (sizes >> 4) & 0xf;
  const indexSize = version >= 1 ? sizes & 0xf : 0;
  const itemCount = readN(version < 2 ? 2 : 4);

  for (let i = 0; i < itemCount && p < iloc.end; i++) {
    const itemId = readN(version < 2 ? 2 : 4);
    const method = version === 1 || version === 2 ? readN(2) & 0xf : 0;
    const dataReference = readN(2);
    const baseOffset = readN(baseOffsetSize);
    const extentCount = readN(2);

    for (let e = 0; e < extentCount && p < iloc.end; e++) {
      p += indexSize;
      const start = baseOffset + readN(offsetSize);
      const end = start + readN(lengthSize);
      if (p > iloc.end) return found; // the table itself is cut off
      found.push({ itemId, start, end, inFile: method === 0 && dataReference === 0 });
    }
  }
  return found;
}

/**
 * Whether the file ends before the data it lists, as after an interrupted
 * download or copy. Decoders do not reliably refuse such a file: they can fill
 * the missing area with a solid colour and report success.
 */
export function isCutShort(bytes: Uint8Array): boolean {
  const meta = findBox(bytes, 0, bytes.length, 'meta');
  if (!meta) return false;
  return itemExtents(bytes, meta).some((x) => x.inFile && x.end > bytes.length);
}

export function typeOf(bytes: Uint8Array, off: number): string {
  return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
}
