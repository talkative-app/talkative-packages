import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { StatusesFeed } from '../lib/statuses-feed.ts';

describe('statuses', () => {
  const feed = new StatusesFeed();
  const playing = { texts: { en: ['Playing'] } };
  const talking = {
    texts: { en: ['Hanging out'] },
    rules: [{ when: { people: { max: 1 } }, texts: { en: ['Warming the seat'] } }],
  };
  const game = {
    id: 'doe-arena',
    name: 'Doe Arena',
    processes: { darwin: [], win32: ['DoeArena.exe'], linux: [] },
  };
  const folders = (
    statuses: Record<string, unknown>,
    games: Record<string, unknown> = {},
  ): { statuses: string; games: string } => {
    const root = mkdtempSync(path.join(tmpdir(), 'statuses-'));
    const write = (folder: string, files: Record<string, unknown>): string => {
      const at = path.join(root, folder);
      mkdirSync(at);
      for (const [name, value] of Object.entries(files)) {
        writeFileSync(path.join(at, name), JSON.stringify(value));
      }

      return at;
    };

    return { statuses: write('statuses', statuses), games: write('games', games) };
  };

  it('The statuses and games in the repository pass', () => {
    assert.deepEqual(feed.problems(), []);
  });

  it('A missing base status, an extra one or an unknown condition is refused', () => {
    const problems = feed
      .problems(
        folders({
          'playing.json': {
            ...playing,
            rules: [{ when: { weather: 'rain' }, texts: { en: ['A'] } }],
          },
          'grinding.json': playing,
        }),
      )
      .join('\n');
    assert.match(problems, /statuses\/talking\.json is missing/);
    assert.match(problems, /statuses\/grinding\.json is not a base status/);
    assert.match(problems, /playing\.json: \/rules\/0\/when/);
  });

  it('A game status needs English texts and known trigger ids', () => {
    const problems = feed
      .problems(
        folders(
          { 'playing.json': playing, 'talking.json': talking },
          {
            'doe-arena.json': {
              ...game,
              status: {
                texts: { pl: ['Gra'] },
                rules: [{ when: { trigger: 'doe.win' }, texts: { en: ['Win'] } }],
              },
            },
          },
        ),
      )
      .join('\n');
    assert.match(problems, /doe-arena\.json: \/status\/texts/);
    assert.match(problems, /doe-arena\.json: \/status\/rules\/0\/when/);
  });

  it('A file named apart from its id or a process another game owns is refused', () => {
    const problems = feed
      .problems(
        folders(
          { 'playing.json': playing, 'talking.json': talking },
          { 'doe.json': game, 'jane-arena.json': { ...game, id: 'jane-arena' } },
        ),
      )
      .join('\n');
    assert.match(problems, /doe\.json: the file is named doe\.json but the game id is doe-arena/);
    assert.match(
      problems,
      /jane-arena\.json: DoeArena\.exe on win32 is already doe-arena's process/,
    );
  });

  it('The feed joins the base statuses and every game without their editor schema links', () => {
    const schema = { $schema: '../schema/status.schema.json' };
    const built = feed.build(
      folders(
        { 'playing.json': { ...schema, ...playing }, 'talking.json': talking },
        { 'doe-arena.json': { $schema: '../schema/game.schema.json', ...game } },
      ),
    );
    assert.deepEqual(built, { statuses: { playing, talking }, games: [game] });
  });
});
