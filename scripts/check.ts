import { readdirSync } from 'node:fs';
import path from 'node:path';

import { StatusesFeed } from './lib/statuses-feed.ts';
import { gitHistory } from './lib/git-history.ts';
import { PackageChecker } from './lib/package-checker.ts';
import { PackageRules } from './lib/package-rules.ts';
import { pullRequestScope, type ScopedSubject } from './lib/pull-request-scope.ts';
import { pullRequestTitle, type PullRequestSubject } from './lib/pull-request-title.ts';
import { repositoryLayout } from './lib/repository-layout.ts';
import { versionBump } from './lib/version-bump.ts';

const root = path.resolve(import.meta.dirname, '../packages');
const ids = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const base = process.env['BASE_REF'];
const title = process.env['PR_TITLE'];
const changed = base === undefined ? new Set<string>() : gitHistory.changedPackages(base);
const checker = new PackageChecker(new PackageRules());

const packageReport = ids.map((id) => {
  const problems = checker.problems(path.join(root, id));
  const after = gitHistory.versionAt('HEAD', id) ?? '0.0.0';
  const bump =
    base !== undefined && changed.has(id)
      ? versionBump.problem(id, gitHistory.versionAt(base, id), after)
      : null;

  return { id, problems: bump === null ? problems : [...problems, bump] };
});

const describe = ({ kind, id }: ScopedSubject, base: string): PullRequestSubject =>
  kind === 'game'
    ? { kind, id, added: !gitHistory.existsAt(base, `games/${id}.json`) }
    : {
        kind,
        id,
        before: gitHistory.versionAt(base, id),
        after: gitHistory.versionAt('HEAD', id) ?? '0.0.0',
      };

const pullRequestProblems = (): string[] => {
  if (base === undefined || title === undefined) return [];

  const files = gitHistory.changedFiles(base);
  const scoped = pullRequestScope.subjectOf(files);
  const subject = scoped === null ? null : describe(scoped, base);
  const titleProblem = pullRequestTitle.problem(title.trim(), subject);

  return [...pullRequestScope.problems(files), ...(titleProblem === null ? [] : [titleProblem])];
};

const report = [
  { id: 'repository layout', problems: repositoryLayout.problems(gitHistory.trackedFiles()) },
  { id: 'statuses', problems: new StatusesFeed().problems() },
  ...(title === undefined ? [] : [{ id: 'pull request', problems: pullRequestProblems() }]),
  ...packageReport,
];

for (const { id, problems } of report) {
  console.log(
    problems.length === 0 ? `✓ ${id}` : `✘ ${id}\n${problems.map((p) => `  - ${p}`).join('\n')}`,
  );
}
process.exit(report.some(({ problems }) => problems.length > 0) ? 1 : 0);
