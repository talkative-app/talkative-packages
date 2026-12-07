import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { GamesList, type GamesFiles } from '../lib/games-list.ts';

describe('games', () => {
  const list = new GamesList();
  const files = (games: unknown, notGames: unknown = []): GamesFiles => {
    const root = mkdtempSync(path.join(tmpdir(), 'games-'));
    const at = {
      games: path.join(root, 'games.json'),
      notGames: path.join(root, 'not-games.json'),
    };
    writeFileSync(at.games, JSON.stringify(games));
    writeFileSync(at.notGames, JSON.stringify(notGames));

    return at;
  };

  it('The games and not-games in the repository pass', () => {
    assert.deepEqual(list.problems(), []);
  });

  it('A game with lines is refused', () => {
    const problems = list
      .problems(files([{ name: 'Doe Arena', status: { rules: [{ statuses: { en: ['A'] } }] } }]))
      .join('\n');

    assert.match(problems, /games\.json: \/0 must NOT have additional properties: status/);
  });

  it('Every game of games.json is listed, with its processes as written', () => {
    const games = [
      { name: 'Doe Arena', processes: { win32: ['DoeArena.exe'] } },
      { name: 'Jane Quest' },
    ];

    assert.deepEqual(list.build(files(games, ['Doe Wallpaper'])), {
      games,
      notGames: ['Doe Wallpaper'],
    });
  });

  it('A name or a process file listed twice, and a not-game that is a game, are refused', () => {
    const problems = list
      .problems(
        files(
          [
            { name: 'Doe Arena', processes: { win32: ['Shared.exe'] } },
            { name: 'doe arena' },
            { name: 'Jane Quest', processes: { win32: ['shared.exe'] } },
          ],
          ['Doe Arena', 'Doe Wallpaper', 'doe wallpaper'],
        ),
      )
      .join('\n');

    assert.match(problems, /\/1: doe arena is already listed at \/0/);
    assert.match(problems, /\/2: shared\.exe on win32 is already a process of Doe Arena/);
    assert.match(problems, /not-games\.json: Doe Arena is a game in games\.json/);
    assert.match(problems, /not-games\.json: doe wallpaper is listed twice/);
  });

  it('A changed or new game is named by its id; an untouched one is not', () => {
    const before = [{ name: 'Doe Arena' }, { name: "Jane's Quest" }];
    const after = [
      { name: 'Doe Arena', processes: { win32: ['DoeArena.exe'] } },
      { name: "Jane's Quest" },
      { name: 'PUBG: Battlegrounds' },
    ];

    assert.deepEqual(list.changed(before, after), ['doe-arena', 'pubg-battlegrounds']);
  });
});
