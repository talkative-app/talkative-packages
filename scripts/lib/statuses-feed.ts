import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';

import { SCHEMA_FOLDER } from './package-rules.ts';

export type GameFile = {
  name: string;
  processes?: Partial<Record<string, string[]>>;
  status: unknown;
};

export type FeedFolders = { statuses: string; games: string; notGames: string };

export const BASE_STATUSES = ['playing', 'talking'];

export const EXAMPLE_GAME = 'example';

export const FEED_FOLDERS: FeedFolders = {
  statuses: path.resolve(import.meta.dirname, '../../statuses'),
  games: path.resolve(import.meta.dirname, '../../games'),
  notGames: path.resolve(import.meta.dirname, '../../not-games.json'),
};

type FeedFile = { file: string; value: unknown };

export class StatusesFeed {
  readonly #game: ValidateFunction<GameFile>;
  readonly #status: ValidateFunction;

  constructor(schemaFolder = SCHEMA_FOLDER) {
    const ajv = new Ajv2020({ allErrors: true });
    const schema = (name: string): object =>
      JSON.parse(readFileSync(path.join(schemaFolder, name), 'utf8'));
    this.#game = ajv.compile<GameFile>(schema('game.schema.json'));
    this.#status = ajv.compile(schema('status.schema.json'));
  }

  problems(folders = FEED_FOLDERS): string[] {
    return [
      ...this.#statusProblems(folders.statuses),
      ...this.#gameProblems(folders.games),
      ...this.#notGameProblems(folders),
    ];
  }

  build(folders = FEED_FOLDERS): {
    statuses: Record<string, unknown>;
    games: unknown[];
    notGames: string[];
  } {
    return {
      statuses: Object.fromEntries(
        this.#read(folders.statuses).map(({ file, value }) => [
          path.basename(file, '.json'),
          this.#bare(value),
        ]),
      ),
      games: this.#read(folders.games)
        .filter(({ file }) => file !== `${EXAMPLE_GAME}.json`)
        .map(({ value }) => this.#bare(value)),
      notGames: this.#notGames(folders.notGames),
    };
  }

  #notGames(file: string): string[] {
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  }

  #notGameProblems(folders: FeedFolders): string[] {
    const names: unknown = this.#notGames(folders.notGames);
    if (
      !Array.isArray(names) ||
      names.some((name) => typeof name !== 'string' || name.trim() === '')
    )
      return ['not-games.json must be a list of app names.'];
    const games = new Set(
      this.#read(folders.games).map(({ value }) => String(Object(value).name).toLowerCase()),
    );
    const seen = new Set<string>();

    return names.flatMap((name: string) => {
      const key = name.toLowerCase();
      const twice = seen.has(key);
      seen.add(key);

      return [
        ...(twice ? [`not-games.json: ${name} is listed twice.`] : []),
        ...(games.has(key) ? [`not-games.json: ${name} is a game in games/.`] : []),
      ];
    });
  }

  #statusProblems(folder: string): string[] {
    const files = this.#read(folder);
    const names = files.map(({ file }) => path.basename(file, '.json'));

    return [
      ...BASE_STATUSES.filter((name) => !names.includes(name)).map(
        (name) => `statuses/${name}.json is missing.`,
      ),
      ...names
        .filter((name) => !BASE_STATUSES.includes(name))
        .map(
          (name) =>
            `statuses/${name}.json is not a base status; a game's status lives in its game file.`,
        ),
      ...files.flatMap(({ file, value }) => this.#statusErrors(file, this.#bare(value), '')),
    ];
  }

  #statusErrors(file: string, status: unknown, at: string): string[] {
    if (!this.#status(status))
      return (this.#status.errors ?? []).map((error) =>
        this.#describe(file, 'the status', {
          ...error,
          instancePath: `${at}${error.instancePath}`,
        }),
      );
    const rules: { when?: unknown }[] = Object(status).rules;

    return rules.findIndex(({ when }) => when === undefined) === rules.length - 1
      ? []
      : [`${file}: ${at}/rules: the last rule, and only the last, has no when.`];
  }

  #gameProblems(folder: string): string[] {
    const owners = new Map<string, string>();
    const processOwners = new Map<string, string>();

    return this.#read(folder).flatMap(({ file, value }) => {
      if (!this.#game(value))
        return (this.#game.errors ?? []).map((error) => this.#describe(file, 'the game', error));
      const key = value.name.toLowerCase();
      const owner = owners.get(key);
      owners.set(key, owner ?? file);
      const clashes = Object.entries(value.processes ?? {}).flatMap(([system, names = []]) =>
        names.flatMap((name) => {
          const at = `${system}:${name.toLowerCase()}`;
          const taken = processOwners.get(at);
          processOwners.set(at, taken ?? file);

          return taken === undefined
            ? []
            : [`${file}: ${name} on ${system} is already a process of ${taken}.`];
        }),
      );

      return [
        ...(owner === undefined ? [] : [`${file}: ${value.name} is already the game in ${owner}.`]),
        ...clashes,
        ...this.#statusErrors(file, value.status, '/status'),
      ];
    });
  }

  #bare(value: unknown): unknown {
    const { $schema: _schema, ...rest } = Object(value);

    return rest;
  }

  #read(folder: string): FeedFile[] {
    if (!existsSync(folder)) return [];

    return readdirSync(folder)
      .filter((file) => file.endsWith('.json'))
      .sort()
      .map((file) => ({ file, value: JSON.parse(readFileSync(path.join(folder, file), 'utf8')) }));
  }

  #describe = (file: string, subject: string, { instancePath, message }: ErrorObject): string =>
    `${file}: ${instancePath === '' ? subject : instancePath} ${message ?? 'is not allowed'}`;
}
