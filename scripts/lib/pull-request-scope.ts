import { EXAMPLE_PACKAGE } from './catalog-builder.ts';
import { EXAMPLE_GAME } from './statuses-feed.ts';

const TOOLING = ['.github/', 'schema/', 'scripts/', 'package.json', 'package-lock.json'];
const GAME_FILE = /^games\/([^/]+)\.json$/;

export type ScopedSubject = { kind: 'package' | 'game'; id: string };

export class PullRequestScope {
  subjectOf(changed: string[]): ScopedSubject | null {
    const [pack] = this.#packages(changed);
    if (pack !== undefined) return { kind: 'package', id: pack };
    const [game] = this.#games(changed);

    return game === undefined ? null : { kind: 'game', id: game };
  }

  problems(changed: string[]): string[] {
    return [
      ...this.#scoped(changed, 'package', this.#packages(changed), (id) => `packages/${id}/`),
      ...this.#scoped(changed, 'game', this.#games(changed), (id) => `games/${id}.json`),
    ];
  }

  #scoped(changed: string[], noun: string, ids: string[], home: (id: string) => string): string[] {
    const [id, ...others] = ids;
    if (id === undefined) return [];
    if (others.length > 0) {
      return [`One pull request changes one ${noun}; this one changes ${ids.join(', ')}.`];
    }

    return changed
      .filter((file) => !file.startsWith(home(id)))
      .map(
        (file) =>
          `${file} is outside ${home(id)}; a ${noun} pull request changes only its ${noun}.`,
      );
  }

  #packages(changed: string[]): string[] {
    if (this.#touchesTooling(changed)) return [];

    const ids = changed
      .filter((file) => file.startsWith('packages/') && file.split('/').length > 2)
      .map((file) => file.split('/')[1] ?? '')
      .filter((id) => id !== EXAMPLE_PACKAGE);

    return [...new Set(ids)].sort();
  }

  #games(changed: string[]): string[] {
    if (this.#touchesTooling(changed)) return [];

    const ids = changed
      .flatMap((file) => GAME_FILE.exec(file)?.[1] ?? [])
      .filter((id) => id !== EXAMPLE_GAME);

    return [...new Set(ids)].sort();
  }

  #touchesTooling(changed: string[]): boolean {
    return changed.some((file) => TOOLING.some((prefix) => file.startsWith(prefix)));
  }
}

export const pullRequestScope = new PullRequestScope();
