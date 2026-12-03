# Changelog

## 1.0.1

- Security: session titles and folder names shown in the pane have control characters removed and are capped at 120 characters.
- Security: the tab-dots step starts Node from the plugin's own folder, not from the project folder.

## 1.0.0

First public version.

- `/sessions` pane: every Claude Code session on this machine, with its state.
- Tab dots in VS Code: the Claude logo on each tab takes the colour of its session's state.
- Works from any user account: no fixed paths, honours `CLAUDE_CONFIG_DIR`.
- Tab dots look for the extension in VS Code, VS Code Insiders, Cursor, Windsurf, VSCodium and VS Code's remote server.
- `node tab-dots/patch.mjs --undo` puts the extension's own files back.
