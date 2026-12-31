import { describe, it, expect } from 'vitest';
// @ts-ignore -- plain JS script with no type declarations
import { runDigest } from '../../scripts/health-digest.mjs';

interface Issue { number: number; state: string; title: string; body: string }

/** An in-memory issue tracker, so weeks can be run one after another. */
function tracker() {
  const list: Issue[] = [];
  const comments: string[] = [];
  const find = (n: number) => list.find((i) => i.number === n)!;
  const github = {
    paginate: async () => list.map((i) => ({ ...i })),
    rest: {
      issues: {
        listForRepo: null,
        create: async ({ title, body }: Issue) => {
          const issue = { number: list.length + 1, state: 'open', title, body };
          list.push(issue);
          return { data: issue };
        },
        update: async ({ issue_number, title, body }: Issue & { issue_number: number }) => {
          Object.assign(find(issue_number), { title, body });
        },
        createComment: async ({ body }: { body: string }) => { comments.push(body); },
      },
    },
  };
  const week = (count: number) => runDigest({
    github,
    context: { repo: { owner: 'o', repo: 'r' } },
    core: { info: () => {} },
    health: {
      retentionDays: 90,
      topErrors: count ? [{ tool: 't', code: 'C', browser: 'b', count }] : [],
    },
    min: 5,
  });
  return { list, comments, week };
}

async function closedAt(count: number) {
  const t = tracker();
  await t.week(count);
  t.list[0].state = 'closed';
  return t;
}

describe('health digest', () => {
  it('opens one issue at the threshold and keeps its count current', async () => {
    const t = tracker();
    await t.week(4);
    expect(t.list).toHaveLength(0);
    await t.week(5);
    await t.week(7);
    expect(t.list).toHaveLength(1);
    expect(t.list[0].title).toContain('×7');
  });

  it('stays quiet on a closed issue while the count has not risen', async () => {
    const t = await closedAt(5);
    await t.week(5);
    await t.week(5);
    expect(t.comments).toEqual([]);
  });

  it('comments once per rise on a closed issue, without reopening it', async () => {
    const t = await closedAt(5);
    await t.week(6);
    await t.week(6);
    expect(t.comments).toHaveLength(1);
    await t.week(8);
    expect(t.comments).toHaveLength(2);
    expect(t.list[0].state).toBe('closed');
  });

  it.each([2, 0])('notices a recurrence after old reports expire down to %i', async (low) => {
    const t = await closedAt(5);
    await t.week(low);
    expect(t.comments).toEqual([]);
    await t.week(5);
    expect(t.comments).toHaveLength(1);
    expect(t.list).toHaveLength(1);
  });
});
