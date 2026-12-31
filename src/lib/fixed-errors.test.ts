import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import changelog from '@/data/changelog.json';
import fixedErrors from '@/data/fixed-errors.json';
import { tools } from '@/data/tools';
import { isValidCode } from './telemetry-codes';

// Runs the Worker's real endpoint and store against an in-memory SQLite database.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

const [fix] = fixedErrors;
const FIXED_AT = Date.parse(fix.fixedAt);

type Event = { ts: number; tool?: string; code?: string; kind?: string; ua?: string };

async function health(events: Event[]) {
  // @ts-ignore -- the Worker is plain JS with no type declarations
  const worker = await import('../../worker/counter.js');
  const db = new DatabaseSync(':memory:');
  const sql = {
    exec(query: string, ...args: unknown[]) {
      const rows = db.prepare(query).all(...args);
      return { toArray: () => rows };
    },
  };
  const store = new worker.FeedbackStore({ storage: { sql } });
  for (const { ts, tool = fix.tool, code = fix.code, kind = 'error', ua = 'desktop-chrome' } of events) {
    db.prepare(
      'INSERT INTO events (ts,day,ip_hash,kind,tool,code,ua_class,fp) VALUES (?,?,?,?,?,?,?,?)',
    ).run(ts, new Date(ts).toISOString().slice(0, 10), 'h', kind, tool, code, ua, `${kind}:${tool}:${code}:${ua}`);
  }
  const res = await worker.default.fetch(
    new Request('https://toolkist.app/health.json'),
    { FEEDBACK: { idFromName: (n: string) => n, get: () => store } },
  );
  return res.json();
}

describe('fixed errors on the health endpoint', () => {
  it('moves errors from before the fix out of the open counts', async () => {
    const data = await health([
      { ts: FIXED_AT - 2 }, { ts: FIXED_AT - 1 },
      { ts: FIXED_AT - 1, kind: 'friction', code: 'NO_SAVING' },
    ]);
    expect(data.topErrors).toEqual([]);
    expect(data.tools).toEqual([{ tool: fix.tool, errors: 0, friction: 1, reports: 0, total: 1 }]);
    expect(data.fixed).toContainEqual({ tool: fix.tool, code: fix.code, count: 2 });
  });

  it('counts the same error as open when it happens after the fix', async () => {
    const data = await health([
      { ts: FIXED_AT - 1 }, { ts: FIXED_AT }, { ts: FIXED_AT + 1, ua: 'ios-safari' },
    ]);
    expect(data.topErrors).toHaveLength(2);
    expect(data.topErrors).toContainEqual({ tool: fix.tool, code: fix.code, browser: 'desktop-chrome', count: 1 });
    expect(data.topErrors).toContainEqual({ tool: fix.tool, code: fix.code, browser: 'ios-safari', count: 1 });
    expect(data.tools[0].errors).toBe(2);
  });

  it('leaves errors without a fix open', async () => {
    const data = await health([{ ts: FIXED_AT - 1, tool: 'image-convert', code: 'HEIC_DECODE_FAIL' }]);
    expect(data.topErrors).toEqual([
      { tool: 'image-convert', code: 'HEIC_DECODE_FAIL', browser: 'desktop-chrome', count: 1 },
    ]);
  });
});

describe('fixed-errors.json', () => {
  it('names a real tool, error code and release, once each', () => {
    for (const e of fixedErrors) {
      expect(tools.map((t) => t.slug)).toContain(e.tool);
      expect(isValidCode('error', e.code)).toBe(true);
      expect(changelog.map((c) => c.version)).toContain(e.version);
      expect(Date.parse(e.fixedAt)).not.toBeNaN();
    }
    // A repeated entry would subtract the same events twice.
    expect(new Set(fixedErrors.map((e) => `${e.tool}:${e.code}`)).size).toBe(fixedErrors.length);
  });
});
