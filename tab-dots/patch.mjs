// Puts a live colour dot on every Claude Code tab in VS Code's editor tab bar.
// Unofficial: it edits the installed Claude Code extension on this machine only.
//
//   node patch.mjs          apply (safe to run again; the mod runs it at each session start)
//   node patch.mjs --undo   put the extension's own file and icons back
//
// Looks in VS Code, VS Code Insiders, Cursor, Windsurf, VSCodium and VS Code's remote
// server. Tested on VS Code only. EXT_ROOT=<folder> points it at one extensions folder.
//
// The extension already picks a tab icon from the state its webview reports
// (running / waiting_input / idle + "unseen completion"); this widens that to a
// dot per state, and reads ~/.claude/session-status/<id>.json (written by the
// session-status mod) for error and interrupted.
// It anchors on strings in the extension's minified code: when a new build changes them,
// it says so and leaves that file alone (the tabs keep their plain logo until this is updated).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Icon names change with each look: VS Code caches tab icons by file name, even across a window reload.
const MARK = 'claude-tint-'
const VERSION = 'claude-tint-v4'
const COLORS = {
  running: '#22C55E',
  pending: '#FACC15',
  done: '#3B82F6',
  plain: '#D97757',
  error: '#EF4444',
  interrupted: '#A855F7',
}
const EDITORS = ['.vscode', '.vscode-insiders', '.cursor', '.windsurf', '.vscode-oss', '.vscode-server']
const roots = process.env.EXT_ROOT
  ? [process.env.EXT_ROOT]
  : EDITORS.map(d => path.join(os.homedir(), d, 'extensions'))
const undo = process.argv.includes('--undo')

for (const extRoot of roots) {
  if (!fs.existsSync(extRoot)) continue
  for (const name of fs.readdirSync(extRoot)) {
    if (!name.startsWith('anthropic.claude-code-')) continue
    const ext = path.join(extRoot, name)
    const file = path.join(ext, 'extension.js')
    if (!fs.existsSync(file)) continue
    try {
      console.log(`${name}: ${undo ? unpatch(ext, file) : patch(ext, file)}`)
    } catch (err) {
      console.log(`${name}: failed: ${err.message}`)
    }
  }
}

function unpatch(ext, file) {
  const backup = file + '.pre-tab-dots'
  if (!fs.existsSync(backup)) return 'nothing to undo'
  // Only this patch is taken out: a file something else changed since is left for the person to restore.
  if (!fs.readFileSync(file, 'utf8').includes(MARK)) return 'not patched (backup kept)'
  fs.renameSync(backup, file)
  const res = path.join(ext, 'resources')
  for (const f of fs.readdirSync(res)) if (f.startsWith(MARK)) fs.rmSync(path.join(res, f))
  return 'restored (reload the VS Code window)'
}

function patch(ext, file) {
  writeIcons(ext)
  const backup = file + '.pre-tab-dots'
  let src = fs.readFileSync(file, 'utf8')
  if (src.includes(VERSION)) return 'already patched'
  // An older version of this patch is in: start again from the copy taken before it.
  if (src.includes(MARK) || src.includes('claude-dot-')) src = fs.readFileSync(backup, 'utf8')
  else fs.writeFileSync(backup, src)

  // 1. Which icon: add running / waiting_input / error / interrupted.
  const pick = /function ([\w$]+)\(([\w$]+),([\w$]+),([\w$]+)\)\{if\(\2\?\.hasPendingPermissions\)return"pending";/
  const m = src.match(pick)
  if (!m) return 'skipped: icon chooser not found in this version'
  const [whole, , , t] = m
  const end = src.indexOf('return"plain"}', m.index)
  if (end < 0 || end - m.index > 600) return 'skipped: icon chooser end not found'
  const head =
    whole.replace('?.hasPendingPermissions)', `?.hasPendingPermissions||${t}?.state==="waiting_input")`) +
    `if(${t}?.state==="running")return"running";` +
    `{let __s;try{__s=JSON.parse(require("node:fs").readFileSync(require("node:path").join(process.env.CLAUDE_CONFIG_DIR||require("node:path").join(require("node:os").homedir(),".claude"),"session-status",${t}?.sessionId+".json"),"utf8")).state}catch{}if(__s==="error"||__s==="interrupted")return __s}`
  src = src.slice(0, m.index) + head + src.slice(m.index + whole.length)

  // 2. Icon files for each state.
  const map = '{pending:"claude-logo-pending.svg",done:"claude-logo-done.svg",plain:"claude-logo.svg"}'
  if (!src.includes(map)) return 'skipped: icon map not found in this version'
  src = src.replace(map, `{${Object.keys(COLORS).map(k => `${k}:"${MARK}${k}.svg"`).join(',')}}`)

  // 3. The mod writes its status file as the turn ends: look again 2 s after going idle.
  const apply = 'applyTabIcon(){if(!this.panelTab)return;'
  if (!src.includes(apply)) return 'skipped: applyTabIcon not found in this version'
  src = src.replace(
    apply,
    apply +
      'clearTimeout(this.__dotT);if(this.tabBadgeAnchor?.state==="idle"&&!this.__dotR)this.__dotT=setTimeout(()=>{this.__dotR=1;try{this.applyTabIconIfPanel()}finally{this.__dotR=0}},2000);',
  )

  // 4. Tabs VS Code restores but has not started yet start grey, not on the bare logo.
  const start = /("resources","claude-logo\.svg"\);[\w$]+\.iconPath=\{light:)/
  if (!start.test(src)) return 'skipped: starting tab icon not found in this version'
  src = src.replace(start, m => m.replace('"claude-logo.svg"', `"${MARK}plain.svg"`))

  fs.writeFileSync(file, `/*${VERSION}*/` + src)
  return 'patched (reload the VS Code window to see it)'
}

// The Claude logo itself in the state's colour (plain keeps Claude's own orange).
function writeIcons(ext) {
  const base = fs.readFileSync(path.join(ext, 'resources/claude-logo.svg'), 'utf8')
  if (!base.includes('fill="#D97757"')) throw new Error('logo colour not found in claude-logo.svg')
  for (const [state, color] of Object.entries(COLORS)) {
    const pulse =
      state === 'running'
        ? '<animate attributeName="opacity" values="1;0.35;1" dur="1.2s" repeatCount="indefinite"/>'
        : ''
    const svg = base
      .replace(/<title>[^<]*<\/title>/, `<title>Claude (${state})</title>`)
      .replace('fill="#D97757"', `fill="${color}"`)
      .replace('</path>', `${pulse}</path>`)
    fs.writeFileSync(path.join(ext, `resources/${MARK}${state}.svg`), svg)
  }
}
