# Session Status for Claude Code

See what every Claude Code session on your machine is doing, without opening each one.

- **A pane.** Type `/sessions` to list every open session with its state: running, waiting for you, finished, interrupted or failed.
- **Tab dots in VS Code.** The Claude logo on each Claude tab takes the colour of its session's state, so you can see at a glance which tab needs you.

| Colour | Meaning |
| --- | --- |
| Green (pulsing) | Running |
| Yellow | Waiting for you: a permission or a question |
| Blue | Finished, and you have not looked yet |
| Red | Ended with an error |
| Purple | Interrupted |
| Orange | Idle |

> **Unofficial.** This project is not made or supported by Anthropic. The tab dots work by changing the installed Claude Code extension's files on your own machine. A new version of the extension can stop the dots from working until this project is updated. Use it at your own risk.

## Requirements

- Claude Code with support for mods (plugins with a hooks module). Tested on 2.1.332.
- For the tab dots only: Node.js 18 or newer on your `PATH`, and the Claude Code extension in VS Code.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install session-status --marketplace Ahmad-Hasasneh/claude-session-status
```

Or from a shell:

```
claude plugin install session-status --marketplace Ahmad-Hasasneh/claude-session-status
```

Answer `y` to add the marketplace, then pick a scope (the user scope covers every project). The install screen asks whether to turn on **Tab dots in VS Code**.

After the first session starts, reload the VS Code window once to see the dots.

## Use

- `/sessions` opens the pane.
- The dots need nothing: they follow each session by themselves.
- After the Claude Code extension updates itself, the dots are applied again when the next session starts. A notice asks you to reload the window.

## Turn the tab dots off

1. Set **Tab dots in VS Code** to off in `/config`.
2. Put the extension's own files back:

   ```
   node tab-dots/patch.mjs --undo
   ```

   Run it from this plugin's folder (`claude plugin list` shows where it is), then reload the VS Code window.

## Uninstall

Do the two steps above first, then:

```
/plugin uninstall session-status
```

The plugin keeps one small file per session in `~/.claude/session-status/`. Delete that folder if you want nothing left.

## How it works

- The mod records each session's state in `~/.claude/session-status/<session id>.json` as the session runs. Nothing leaves your machine.
- The pane reads those files together with Claude Code's own list of live sessions.
- `tab-dots/patch.mjs` adds a few lines to the extension's `extension.js` so the tab icon follows the same state, and writes recoloured copies of the logo next to the original. It keeps the original as `extension.js.pre-tab-dots`. If a new build no longer matches, it changes nothing and says so.

## Supported systems

| | Pane | Tab dots |
| --- | --- | --- |
| macOS | Tested | Tested (VS Code) |
| Linux | Should work, not tested by the author | Unit-tested in CI |
| Windows | Should work, not tested by the author | Unit-tested in CI |

The tab dots also look for the extension in VS Code Insiders, Cursor, Windsurf, VSCodium and VS Code's remote server. Only VS Code has been tested by hand.

## Development

```
claude --plugin-dir .            # run the mod from this folder
claude plugin validate .         # check the manifest and the hooks module
node --test tab-dots/patch.test.mjs
```

## Credits

The icon uses the "monitor-dot" symbol from [Lucide](https://lucide.dev) (ISC License, © Lucide Contributors), recoloured.

## License

[MIT](LICENSE)
