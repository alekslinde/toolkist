// Turns public error groups into GitHub issues. Run weekly by
// .github/workflows/health-digest.yml.
//
// The endpoint publishes counts and no dates, on purpose. So whether a closed
// issue is recurring is judged by its count rising above the one recorded in
// the issue body, not by the count merely being non-zero: rows from before the
// fix stay in the total until they expire.

const MARKER = /<!-- health-digest:(.+?) -->/;
const COUNT = /\*\*(\d+)\*\* reports/;

const keyOf = (e) => `${e.tool}:${e.code}:${e.browser}`;

function render(e, retentionDays) {
  return {
    title: `[${e.tool}] ${e.code} on ${e.browser} (×${e.count})`,
    body: [
      `<!-- health-digest:${keyOf(e)} -->`,
      `**${e.count}** reports in the last ${retentionDays} days.`,
      '',
      `| | |`,
      `|---|---|`,
      `| Tool | \`${e.tool}\` |`,
      `| Code | \`${e.code}\` |`,
      `| Browser | ${e.browser} |`,
      '',
      'Reported automatically from the public health endpoint. The count is',
      'the priority signal; it reflects events, not distinct people.',
      '',
      'Telemetry carries a code and a coarse browser class only — no',
      'filename, no file contents, no exception message — so reproducing',
      'this means finding a file of the relevant type that triggers the code.',
    ].join('\n'),
  };
}

export async function runDigest({ github, context, core, health, min }) {
  const { topErrors = [], retentionDays } = health;
  const { issues } = github.rest;
  const repo = { owner: context.repo.owner, repo: context.repo.repo };

  // One issue per group, found by a marker in the body rather than by title —
  // a title carries a count and so changes every week.
  const existing = await github.paginate(issues.listForRepo, {
    ...repo, state: 'all', labels: 'telemetry', per_page: 100,
  });
  const byKey = new Map();
  for (const issue of existing) {
    const key = issue.body?.match(MARKER)?.[1];
    if (key && !byKey.has(key)) byKey.set(key, issue);
  }

  for (const e of topErrors) {
    const key = keyOf(e);
    const match = byKey.get(key);
    if (match?.state === 'closed' || e.count < min) continue;

    if (!match) {
      const created = await issues.create({
        ...repo, ...render(e, retentionDays), labels: ['telemetry', 'bug'],
      });
      core.info(`opened #${created.data.number} for ${key}`);
      continue;
    }
    await issues.update({ ...repo, issue_number: match.number, ...render(e, retentionDays) });
    core.info(`updated #${match.number} for ${key}`);
  }

  // Closed issues, including those whose group has since expired. The recorded
  // count follows the total down as old rows expire, so that a later rise is
  // still noticed.
  const current = new Map(topErrors.map((e) => [keyOf(e), e]));
  for (const [key, issue] of byKey) {
    if (issue.state !== 'closed') continue;
    const recorded = Number(issue.body.match(COUNT)?.[1] ?? 0);
    const [tool, code, browser] = key.split(':');
    const e = current.get(key) ?? { tool, code, browser, count: 0 };
    const recurring = e.count > recorded && e.count >= min;

    if (recurring) {
      // Say so rather than silently reopening, because a fix that did not hold
      // is a different problem from a new one.
      await issues.createComment({
        ...repo,
        issue_number: issue.number,
        body: `Reported again — **${e.count}** in the last ${retentionDays} days, up from ${recorded} when last recorded.`,
      });
      core.info(`commented on closed #${issue.number} for ${key}`);
    }
    if (recurring || e.count < recorded) {
      await issues.update({ ...repo, issue_number: issue.number, ...render(e, retentionDays) });
    }
  }
}
