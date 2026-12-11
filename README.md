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

- Project path, branch, dirty state, and local change summary.
- Session context usage, including an amber `compaction likely soon` warning at
  80% usage and the active compaction state.
- Up to two running shell commands and the four most recent tool activities.
- The most recent failed tool for 15 seconds. A new user turn clears the
  failure row.
- Up to three running subagents, including elapsed time and their own context
  percentage.
- Optional Codex 5-hour and weekly usage limits.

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
        "codexUsage": true,
        "compaction": false,
        "context": true,
        "git": true,
        "shell": true,
        "tools": true
      }
    }
  ]
}
```

| Option | Controls |
| --- | --- |
| `agents` | Running subagents, elapsed time, and context usage |
| `codexUsage` | Disabled by default. Set to `true` to show Codex 5-hour and weekly usage limits. |
| `compaction` | Active compaction state and the 80% context warning |
| `context` | Current session context usage |
| `git` | Branch, dirty state, and change summary |
| `shell` | Running shell commands |
| `tools` | Recent tool activity and brief tool-failure row |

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

OpenCode discovers `.opencode/plugins/tui/status.tsx` automatically. Start or
open a session to see the HUD under the prompt.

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
