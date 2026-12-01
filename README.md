# talkative packages

Themes and sound packs for [talkative](https://github.com/talkative-app), installed from the app's
Settings → Packages. This repository is the official one; anyone can start their own from it with
**Use this template**.

## Add a package

1. Copy `packages/example` to `packages/<your-id>` and edit it. The example shows everything a
   package can do; it is checked like any package but never published.
2. Open a pull request. The `check` job tests the package; the maintainer reviews it.
3. Once merged, `publish` puts it in `catalog.json` on this repository's Pages address.

To change a package later, raise its `version`. The check refuses a change without one.
[CONTRIBUTING.md](CONTRIBUTING.md) walks through it.

## Statuses

Every mood and vibe line in talkative comes from here. `publish` joins `statuses/` and `games/`
into `statuses.json` beside `catalog.json`; each realm fetches it every hour and hands it to its
apps. The check follows `schema/status.schema.json` and `schema/game.schema.json`.

- `statuses/playing.json`: anyone playing a game that has no status of its own.
- `statuses/talking.json`: a call where no game is shared (Chilling on screen).
- `games/example.json`: every condition in one game; checked like any game, never published. Copy
  it to start a game.
- `games/<name>.json`: a game's own lines: its `name`, exactly as its launcher (Steam, Epic, Riot)
  or the player names it, its `status`, and for a game no launcher finds (Minecraft) its process
  files per system in `processes` (`win32`, `darwin`, `linux`), written as the system lists them
  (`Minecraft.Windows.exe`). talkative finds launcher games by itself; a game without a file here
  reads `playing`. Two files with one name, or one process file on one system in two games, are
  refused.
- `not-games.json`: apps a launcher installs that are not games (Wallpaper Engine), by the name
  their launcher gives them. talkative never detects them, and a realm forgets what it held for
  one. A name listed twice, or also a game in `games/`, is refused.

A status is an ordered list of `rules`. Each rule has a `when` condition and its `statuses`
(language → lines, `en` required; other languages fall back to English); the first rule that holds
wins. The last rule, and only the last, has no `when`: it holds whenever none above it does.
Everyone in a call sees the same line.

| Condition | Holds when                                                                |
| --------- | ------------------------------------------------------------------------- |
| `time`    | the play or the call has run `from` minutes and not yet `to` minutes      |
| `people`  | the call has `min` to `max` people                                        |
| `players` | `min` to `max` people in the call play the same game                      |
| `trigger` | a game trigger fires (`league.feeding`, `league.lobby`…)                  |
| `on`      | the line is a `person`'s (in member rows) or a `call`'s (under a channel) |
| `all`     | every condition in the list holds                                         |
| `any`     | one condition in the list holds                                           |
| `not`     | the condition does not hold                                               |

```json
{
  "rules": [
    {
      "when": { "all": [{ "people": { "min": 10 } }, { "time": { "from": 15 } }] },
      "statuses": { "en": ["Server night"] }
    },
    { "when": { "on": "call" }, "statuses": { "en": ["Building a base"] } },
    { "statuses": { "en": ["Mining", "Crafting"] } }
  ]
}
```

`{{game}}` in a line is the game's name (`Playing {{game}}`); a line holds no other braces.

A person's line reads "<line> in <channel>", so a line never ends in "in". Keep a line short:
about 16 characters for a person, 18 for a call with a game, 26 without.

## Read more

| File                                       |                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------- |
| [CONTRIBUTING.md](CONTRIBUTING.md)         | how to contribute a package or a fix                                                  |
| [GUIDE.md](GUIDE.md)                       | layout, the manifest, limits and how a theme is written                               |
| [schema/reference.md](schema/reference.md) | sound events, parts, root attributes and tokens a package can hook into, from the app |

## Run it locally

Node 26. The check follows the rules in `schema/`: `manifest.schema.json` (the manifest as JSON
Schema) and `rules.json` (file names, size and sound lengths); `reference.md` lists what a
package can hook into. Every talkative release writes them here, so they always match the newest
app.

```sh
npm ci
npm run check
npm test
npm run catalog
```

## Your own repository

A copy made with **Use this template** publishes its catalog to its own Pages address (Settings →
Pages → Source: GitHub Actions); add that address in the app with Add Repository…. Its `schema/` stays as it was copied; copy the
folder from this repository again to follow a newer talkative.
