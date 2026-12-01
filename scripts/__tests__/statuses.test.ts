import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { StatusesFeed } from '../lib/statuses-feed.ts';

describe('statuses', () => {
  const feed = new StatusesFeed();
  const playing = { rules: [{ statuses: { en: ['Playing'] } }] };
  const talking = {
    rules: [
      { when: { people: { max: 1 } }, statuses: { en: ['Warming the seat'] } },
      { statuses: { en: ['Hanging out'] } },
    ],
  };
  const game = { name: 'Doe Arena', status: playing };
  const folders = (
    statuses: Record<string, unknown>,
    games: Record<string, unknown> = {},
    notGames: unknown = [],
  ): { statuses: string; games: string; notGames: string } => {
    const root = mkdtempSync(path.join(tmpdir(), 'statuses-'));
    const write = (folder: string, files: Record<string, unknown>): string => {
      const at = path.join(root, folder);
      mkdirSync(at);
      for (const [name, value] of Object.entries(files)) {
        writeFileSync(path.join(at, name), JSON.stringify(value));
      }

      return at;
    };

    const notGamesFile = path.join(root, 'not-games.json');
    writeFileSync(notGamesFile, JSON.stringify(notGames));

    return {
      statuses: write('statuses', statuses),
      games: write('games', games),
      notGames: notGamesFile,
    };
  };

  it('The statuses and games in the repository pass', () => {
    assert.deepEqual(feed.problems(), []);
  });

  it('A missing base status, an extra one or an unknown condition is refused', () => {
    const problems = feed
      .problems(
        folders({
          'playing.json': {
            rules: [{ when: { weather: 'rain' }, statuses: { en: ['A'] } }, ...playing.rules],
          },
          'grinding.json': playing,
        }),
      )
      .join('\n');
    assert.match(problems, /statuses\/talking\.json is missing/);
    assert.match(problems, /statuses\/grinding\.json is not a base status/);
    assert.match(problems, /playing\.json: \/rules\/0\/when/);
  });

  it('A game status needs English lines and known trigger ids', () => {
    const problems = feed
      .problems(
        folders(
          { 'playing.json': playing, 'talking.json': talking },
          {
            'doe-arena.json': {
              ...game,
              status: {
                rules: [
                  { when: { trigger: 'doe.win' }, statuses: { en: ['Win'] } },
                  { statuses: { pl: ['Gra'] } },
                ],
              },
            },
          },
        ),
      )
      .join('\n');
    assert.match(problems, /doe-arena\.json: \/status\/rules\/1\/statuses/);
    assert.match(problems, /doe-arena\.json: \/status\/rules\/0\/when/);
  });

  it('Only the last rule of a status goes without when', () => {
    const last = { statuses: { en: ['Playing'] } };
    const held = { when: { on: 'call' }, statuses: { en: ['In a call'] } };
    const problems = feed
      .problems(
        folders(
          { 'playing.json': { rules: [last, held] }, 'talking.json': talking },
          { 'doe-arena.json': { ...game, status: { rules: [held] } } },
        ),
      )
      .join('\n');
    assert.match(problems, /playing\.json: \/rules: the last rule, and only the last, has no when/);
    assert.match(problems, /doe-arena\.json: \/status\/rules: the last rule/);
  });

  it('A game needs a status, and two games with one name are refused', () => {
    const problems = feed
      .problems(
        folders(
          { 'playing.json': playing, 'talking.json': talking },
          {
            'doe.json': game,
            'doe-again.json': { ...game, name: 'DOE ARENA' },
            'jane.json': { name: 'Jane Quest' },
          },
        ),
      )
      .join('\n');
    assert.match(problems, /doe\.json: Doe Arena is already the game in doe-again\.json/);
    assert.match(problems, /jane\.json: the game must have required property 'status'/);
  });

  it('A process file names one game per system, and a placeholder other than {{game}} is refused', () => {
    const problems = feed
      .problems(
        folders(
          { 'playing.json': playing, 'talking.json': talking },
          {
            'doe.json': { ...game, processes: { win32: ['Doe.exe'] } },
            'jane.json': {
              name: 'Jane Quest',
              processes: { win32: ['doe.EXE'], darwin: ['Doe.exe'] },
              status: { rules: [{ statuses: { en: ['Questing in {{game}}'] } }] },
            },
            'john.json': {
              name: 'John Racer',
              status: { rules: [{ statuses: { en: ['Racing in {{gam}}'] } }] },
            },
          },
        ),
      )
      .join('\n');
    assert.match(problems, /jane\.json: doe\.EXE on win32 is already a process of doe\.json/);
    assert.doesNotMatch(problems, /darwin/);
    assert.match(problems, /john\.json: \/status\/rules\/0\/statuses\/en\/0 must match pattern/);
    assert.doesNotMatch(problems, /jane\.json: \/status/);
  });

  it('Not-games are app names, each once and none a game', () => {
    const base = { 'playing.json': playing, 'talking.json': talking };
    const problems = feed
      .problems(
        folders(base, { 'doe.json': game }, ['Doe Wallpaper', 'doe wallpaper', 'Doe Arena']),
      )
      .join('\n');
    assert.match(problems, /not-games\.json: doe wallpaper is listed twice/);
    assert.match(problems, /not-games\.json: Doe Arena is a game in games\//);
    assert.match(feed.problems(folders(base, {}, [''])).join('\n'), /must be a list of app names/);
    assert.deepEqual(feed.problems(folders(base, {}, ['Doe Wallpaper'])), []);
  });

  it('The feed joins the base statuses and every game but the example without their editor schema links', () => {
    const schema = { $schema: '../schema/status.schema.json' };
    const built = feed.build(
      folders(
        { 'playing.json': { ...schema, ...playing }, 'talking.json': talking },
        {
          'doe-arena.json': { $schema: '../schema/game.schema.json', ...game },
          'example.json': { ...game, name: 'Example Game' },
        },
      ),
    );
    assert.deepEqual(built, { statuses: { playing, talking }, games: [game], notGames: [] });
  });
});
