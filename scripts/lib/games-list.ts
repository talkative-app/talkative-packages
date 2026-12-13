import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';

import { SCHEMA_FOLDER } from './package-rules.ts';

export type GameEntry = {
  name: string;
  processes?: Partial<Record<string, string[]>>;
};

export type GamesFiles = { games: string; notGames: string };

export type GamesFeed = { games: GameEntry[]; notGames: string[] };

export const GAMES_FILES: GamesFiles = {
  games: path.resolve(import.meta.dirname, '../../games.json'),
  notGames: path.resolve(import.meta.dirname, '../../not-games.json'),
};

export class GamesList {
  readonly #game: ValidateFunction<GameEntry>;

  constructor(schemaFolder = SCHEMA_FOLDER) {
    const ajv = new Ajv2020({ allErrors: true });
    this.#game = ajv.compile<GameEntry>(
      JSON.parse(readFileSync(path.join(schemaFolder, 'game.schema.json'), 'utf8')),
    );
  }

  problems(files = GAMES_FILES): string[] {
    const games: unknown = this.#list(files.games);
    if (!Array.isArray(games)) return ['games.json must be a list of games.'];

    return [...this.#gameProblems(games), ...this.#notGameProblems(games, files.notGames)];
  }

  build(files = GAMES_FILES): GamesFeed {
    return { games: this.#list(files.games), notGames: this.#list(files.notGames) };
  }

  changed(before: readonly GameEntry[], after: readonly GameEntry[]): string[] {
    const was = new Map(before.map((game) => [game.name.toLowerCase(), JSON.stringify(game)]));

    return after
      .filter((game) => was.get(game.name.toLowerCase()) !== JSON.stringify(game))
      .map(({ name }) => this.idOf(name));
  }

  idOf(name: string): string {
    return name
      .toLowerCase()
      .replaceAll("'", '')
      .replaceAll(/[^a-z0-9]+/g, '-')
      .replaceAll(/^-|-$/g, '');
  }

  #gameProblems(games: unknown[]): string[] {
    const owners = new Map<string, number>();
    const processOwners = new Map<string, string>();

    return games.flatMap((value, index) => {
      const at = `games.json: /${index}`;
      if (!this.#game(value))
        return (this.#game.errors ?? []).map((error) => this.#describe(at, error));
      const key = value.name.toLowerCase();
      const owner = owners.get(key);
      owners.set(key, owner ?? index);
      const clashes = Object.entries(value.processes ?? {}).flatMap(([system, names = []]) =>
        names.flatMap((name) => {
          const process = `${system}:${name.toLowerCase()}`;
          const taken = processOwners.get(process);
          processOwners.set(process, taken ?? value.name);

          return taken === undefined
            ? []
            : [`${at}: ${name} on ${system} is already a process of ${taken}.`];
        }),
      );

      return [
        ...(owner === undefined ? [] : [`${at}: ${value.name} is already listed at /${owner}.`]),
        ...clashes,
      ];
    });
  }

  #notGameProblems(games: unknown[], file: string): string[] {
    const names: unknown = this.#list(file);
    if (
      !Array.isArray(names) ||
      names.some((name) => typeof name !== 'string' || name.trim() === '')
    )
      return ['not-games.json must be a list of app names.'];
    const listed = new Set(games.map((game) => String(Object(game).name).toLowerCase()));
    const seen = new Set<string>();

    return names.flatMap((name: string) => {
      const key = name.toLowerCase();
      const twice = seen.has(key);
      seen.add(key);

      return [
        ...(twice ? [`not-games.json: ${name} is listed twice.`] : []),
        ...(listed.has(key) ? [`not-games.json: ${name} is a game in games.json.`] : []),
      ];
    });
  }

  #list<T>(file: string): T[] {
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  }

  #describe = (at: string, { instancePath, message, params }: ErrorObject): string =>
    `${at}${instancePath} ${message ?? 'is not allowed'}${
      'additionalProperty' in params ? `: ${String(params.additionalProperty)}` : ''
    }`;
}
