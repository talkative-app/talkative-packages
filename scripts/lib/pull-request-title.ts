export type PullRequestSubject =
  | { kind: 'package'; id: string; before: string | null; after: string }
  | { kind: 'game'; id: string; added: boolean };

const TITLE = /^(feat|fix|docs|chore|ci|refactor|test): \S/;

export class PullRequestTitle {
  problem(title: string, subject: PullRequestSubject | null): string | null {
    if (subject === null) {
      return TITLE.test(title)
        ? null
        : `The title "${title}" needs a type: feat, fix, docs, chore, ci, refactor or test, then ": ".`;
    }

    const expected = this.#expected(subject);

    return title === expected
      ? null
      : `The title is "${title}"; this pull request is "${expected}".`;
  }

  #expected(subject: PullRequestSubject): string {
    if (subject.kind === 'game') {
      return `${subject.added ? 'add-game' : 'update-game'}: ${subject.id}`;
    }

    return `${subject.before === null ? 'add-package' : 'update-package'}: ${subject.id} ${subject.after}`;
  }
}

export const pullRequestTitle = new PullRequestTitle();
