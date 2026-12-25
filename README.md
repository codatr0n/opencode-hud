# OpenCode HUD

> [!NOTE]
> This is a maintained fork of [ndom91/opencode-hud](https://github.com/ndom91/opencode-hud),
> updated for OpenCode >= 2.4.4 (effect 4.1.0 / `@opencode/plugin` SDK) and the current
> theme token API. See [Fork Maintenance](#fork-maintenance) for install and release details.

[![npm version](https://img.shields.io/npm/v/%40ndom91/opencode-hud?style=flat-square&logo=npm&logoColor=white&label=npm)](https://www.npmjs.com/package/@ndom91/opencode-hud)
[![npm downloads](https://img.shields.io/npm/dw/%40ndom91/opencode-hud?style=flat-square&logo=npm&logoColor=white&label=downloads)](https://www.npmjs.com/package/@ndom91/opencode-hud)
[![license](https://img.shields.io/github/license/ndom91/opencode-hud?style=flat-square&label=license)](./LICENSE)
[![OpenCode 2 plugin](https://img.shields.io/badge/OpenCode2-%20plugin-5E5CE6?style=flat-square)](https://opencode.ai)

OpenCode 2 plugin that displays a persistent status HUD below the text input in
the TUI. It is a native TUI plugin, not an assistant-message renderer, so it
does not add HUD content to a session transcript.

![](./.github/assets/screenshot_004.png)

## Install

Add it to the `plugins` array in `~/.config/opencode/cli.json`, for example:

```json
{
  "plugins": [
    "@ndom91/opencode-hud"
  ]
}
```

OpenCode downloads and loads the package. Restart OpenCode after changing the configuration.

> [!WARNING]
> To show `5h` and `weekly` Codex subscription usage, the HUD plugin queries the OpenAI endpoint through
> your system's Codex authorization. This is disabled by default. See [PRIVACY.md](./PRIVACY.md) before
> enabling it with the `codexUsage` package option. This is the same mechanism as used by
> [CodexBar](https://github.com/steipete/CodexBar/) and others.

## Status Rows

The default HUD can show the following native TUI data:

- Project folder name, branch, and dirty state. Local change totals are
  optional via `gitStats`.
- Session title and elapsed session time, e.g. `⏱ 1h 37m`.
- Session cost in USD, subagents included, when the provider reports pricing.
- Output speed of the latest turn, e.g. `out: 42.0 tok/s`.
- Session context usage, colored as it approaches the warning (80%) and
  critical (90%) thresholds, with a `compaction likely soon` warning, the
  active compaction state, and a `Compactions: N` count. The count covers the
  messages OpenCode has loaded, so it can be low after reopening a long session.
- Cumulative session tokens with an in/out/cache breakdown, on their own bottom row.
- Prompt-cache hit rate for the latest turn, e.g. `Cache 99.9%`.
- Up to two running shell commands and the four most recent tool activities.
- The most recent failed tool for 15 seconds. A new user turn clears the
  failure row.
- Up to three running subagents, including their model, elapsed time, and
  context percentage.
- Optional Codex 5-hour and weekly usage limits.
- Optional model badge with its variant, e.g. `[Opus 4.5 high]`. Disabled by
  default because the input line already shows the selected model.

## Configuration

The default HUD shows all available status rows. Disable individual groups with
package options in `~/.config/opencode/cli.json`:

```json
{
  "plugins": [
    {
      "package": "@ndom91/opencode-hud",
      "options": {
        "agents": false,
        "cache": true,
        "codexUsage": true,
        "compaction": false,
        "context": true,
        "contextCritical": 90,
        "contextWarning": 80,
        "cost": true,
        "git": true,
        "gitStats": true,
        "layout": "expanded",
        "model": true,
        "session": true,
        "shell": true,
        "speed": true,
        "tokens": true,
        "tools": true,
        "version": true
      }
    }
  ]
}
```

| Option | Controls |
| --- | --- |
| `agents` | Running subagents, their model, elapsed time, and context usage |
| `cache` | Prompt-cache hit rate of the latest turn, e.g. `Cache 99.9%` |
| `codexUsage` | Disabled by default. Set to `true` to show Codex 5-hour and weekly usage limits. |
| `compaction` | Active compaction state, the `contextWarning` advisory, and the compaction count |
| `context` | Current session context usage |
| `contextCritical` | Context percentage at which the usage row turns red (default 90) |
| `contextWarning` | Context percentage at which the usage row turns amber and the compaction warning appears (default 80) |
| `cost` | Session cost in USD, subagents included, hidden when the provider reports no pricing |
| `git` | Branch and dirty state |
| `gitStats` | Disabled by default. Set to `true` to show local change totals (added/removed lines and file counts). |
| `layout` | `expanded` (default) for detailed rows, or `compact` for a [single line](#compact-layout). |
| `model` | Disabled by default. Set to `true` to show the model badge with its variant. |
| `session` | Session title and elapsed session time |
| `shell` | Running shell commands |
| `speed` | Output speed of the latest turn, e.g. `out: 42.0 tok/s`. It measures streaming time only, like OpenCode's own rate, and excludes the wait for the first token and tool runs. |
| `tokens` | Cumulative session tokens with an in/out/cache breakdown, on their own bottom row |
| `tools` | Recent tool activity and brief tool-failure row |
| `version` | Disabled by default. Set to `true` to show the OpenCode version, e.g. `OC v2.6.4`. |

### Compact Layout

With `"layout": "compact"`, the HUD uses one line:

```text
[Opus 4.5 high] opencode-hud | main * | Context 42% | $1.24 | out: 42.0 tok/s | ◐ 2 agents, 1 tool
```

The options above still turn each segment on or off. Activity is reduced to
counts of running agents, shells, and tools, plus `◐ Compacting` and a failed
tool. The title, session time, version, tokens, cache, and Codex segments are
only available in the expanded layout. The context percentage changes color at
the same thresholds, which replaces the separate compaction warning.

### Built-in Footer

OpenCode's built-in footer shows context tokens, percentage, cache, and cost on
the right of the prompt row. To avoid duplicates, the HUD replaces that built-in
contribution whenever `context`, `cache`, or `cost` is enabled (the default).
Disable all three to keep the built-in footer. When the HUD replaces the footer,
it re-renders the palette hint (`ctrl+p commands`) itself, following OpenCode's
"Shortcut hints" setting (`prompt.hints` in `cli.json`, on by default), and the
`esc exit shell mode` hint. The rest of the built-in footer has no HUD
equivalent: the editor file label, the session goal, script, image, and video job
counts, and anything other plugins add to `prompt.footer`.

## Local Development

Requirements:

- `opencode2`
- Node.js 24+

Install dependencies and validate the project:

```sh
pnpm install
pnpm format
pnpm typecheck
pnpm test
```

Start OpenCode from this repository:

```sh
opencode2 .
```

OpenCode discovers `.opencode/plugins/opencode-hud/tui.ts` automatically (plugin
folders under `.opencode/plugins/<name>/` expose their TUI entrypoint as `tui.ts`).
Start or open a session to see the HUD under the prompt.

> [!NOTE]
> The OpenCode 2 plugin API is beta and liable to change. Please check [NOTES.md](./NOTES.md) and validate
against the installed `@opencode/plugin` runtime types if making changes.

## Fork Maintenance

This fork is maintained at **`codatr0n/opencode-hud`**. Remotes in the working clone:

| Remote | URL | Purpose |
| --- | --- | --- |
| `origin` | `https://github.com/codatr0n/opencode-hud` | Push target, release tags, installs |
| `upstream` | `https://github.com/ndom91/opencode-hud` | Original project (currently dormant); fetch only |

### Installing this fork

On any machine:

```sh
opencode plugin add codatr0n/opencode-hud
```

or in `opencode.jsonc` / `cli.json`:

```jsonc
{ "plugins": ["codatr0n/opencode-hud"] }
```

For day-to-day development on the maintainer machine, point the config at the local
clone instead (`"plugins": ["/Users/funk/code/opencode-hud"]`) — the server watches and
hot-reloads it, and the TUI picks up changes on next session start.

### Bumping and releasing

1. Validate: `pnpm typecheck && pnpm test && pnpm format`
2. Bump `version` in `package.json` using `0.2.x-fork.N` so it never collides with a
   potential future upstream release
3. Commit and tag:
   ```sh
   git commit -am "chore: release <version>"
   git tag -a v<version> -m "<summary>"
   git push origin main --follow-tags
   ```
4. Publish the GitHub release (the `--target` flag is required because the tag is fork
   local):
   ```sh
   gh release create v<version> -R codatr0n/opencode-hud --target main \
     --title "<version>" --notes "<changes>"
   ```

### Syncing from upstream

If the original repo becomes active again:

```sh
git fetch upstream
git log --oneline main..upstream/main   # review what changed
git merge upstream/main                 # resolve; re-check theme + SDK pins
```

After merging, re-validate against the pinned `@opencode/plugin` version: the plugin
breaks if its schema chain uses effect APIs renamed or removed in the effect version
OpenCode bundles (e.g. the `Schema.isStartsWith` → `isStartingWith` rename that broke
0.2.3 on OpenCode 2.4.4).

## License

MIT
