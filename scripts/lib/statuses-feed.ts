import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';

import { SCHEMA_FOLDER } from './package-rules.ts';

export type GameFile = { id: string; processes: Record<string, string[]>; status?: unknown };

export type FeedFolders = { statuses: string; games: string };

export const BASE_STATUSES = ['playing', 'talking'];

export const EXAMPLE_GAME = 'example';

export const FEED_FOLDERS: FeedFolders = {
  statuses: path.resolve(import.meta.dirname, '../../statuses'),
  games: path.resolve(import.meta.dirname, '../../games'),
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
    return [...this.#statusProblems(folders.statuses), ...this.#gameProblems(folders.games)];
  }

  build(folders = FEED_FOLDERS): { statuses: Record<string, unknown>; games: unknown[] } {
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
    };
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
    const games = this.#read(folder);
    const owners = new Map<string, string>();
    const clashes = games.flatMap(({ file, value }) => {
      if (!this.#game(value)) return [];

      return Object.entries(value.processes).flatMap(([platform, names]) =>
        names.flatMap((name) => {
          const key = `${platform}:${name.toLowerCase()}`;
          const owner = owners.get(key);
          owners.set(key, owner ?? value.id);

          return owner === undefined || owner === value.id
            ? []
            : [`${file}: ${name} on ${platform} is already ${owner}'s process.`];
        }),
      );
    });

    return [
      ...games.flatMap(({ file, value }) => {
        if (!this.#game(value))
          return (this.#game.errors ?? []).map((error) => this.#describe(file, 'the game', error));

        return [
          ...(value.id === path.basename(file, '.json')
            ? []
            : [`${file}: the file is named ${file} but the game id is ${value.id}.`]),
          ...(value.status === undefined ? [] : this.#statusErrors(file, value.status, '/status')),
        ];
      }),
      ...clashes,
    ];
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
