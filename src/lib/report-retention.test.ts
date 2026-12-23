import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

// Runs the Worker's real FeedbackStore against an in-memory SQLite database, so
// the retention window is checked by what is left in the tables.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
const ROOT = join(import.meta.dirname, '../..');
const DAY = 86_400_000;

async function setup() {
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
  const dayAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

  for (const age of [0, 89, 90, 91, 400]) {
    db.prepare(
      'INSERT INTO reports (ts,ip_hash,day,content_hash,original,compressed) VALUES (?,?,?,?,?,?)',
    ).run(Date.now() - age * DAY, 'h', dayAgo(age), 'c', `age ${age}`, 'x');
    db.prepare(
      'INSERT INTO events (ts,day,ip_hash,kind,tool,code,ua_class,fp) VALUES (?,?,?,?,?,?,?,?)',
    ).run(Date.now() - age * DAY, dayAgo(age), 'h', 'error', `age ${age}`, 'UNKNOWN', 'other', 'f');
  }
  return { worker, db, store };
}

const KEPT = ['age 0', 'age 89', 'age 90'];

describe('report retention', () => {
  it('deletes reports and events past the window and keeps the rest', async () => {
    const { db, store } = await setup();
    const res = await store.fetch(new Request('https://x/?action=prune'));
    expect(await res.json()).toMatchObject({ ok: true, remaining: 3, remainingReports: 3 });

    const column = (q: string) => db.prepare(q).all().map((r: { v: string }) => r.v);
    expect(column('SELECT original AS v FROM reports ORDER BY id')).toEqual(KEPT);
    expect(column('SELECT tool AS v FROM events ORDER BY id')).toEqual(KEPT);
  });

  it('runs from the scheduled handler', async () => {
    const { worker, db, store } = await setup();
    const pending: Promise<unknown>[] = [];
    await worker.default.scheduled(
      {},
      { FEEDBACK: { idFromName: (n: string) => n, get: () => store } },
      { waitUntil: (p: Promise<unknown>) => pending.push(p) },
    );
    await Promise.all(pending);
    expect(db.prepare('SELECT COUNT(*) AS n FROM reports').get().n).toBe(3);
  });

  it('states the same window wherever people are told about it', () => {
    const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
    const days = read('worker/counter.js').match(/const RETENTION_DAYS = (\d+)/)![1];
    expect(read('src/pages/legal.astro')).toContain(`Reports are deleted after ${days} days`);
    expect(read('SECURITY.md')).toContain(`Reports are deleted after ${days} days`);
    expect(read('src/pages/tools/token-saver.astro')).toContain(`stored for ${days} days`);
  });
});
