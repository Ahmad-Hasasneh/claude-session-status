import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Row } from '../types'

const PANE = 'session-status'
const DAY = 86_400_000

// Claude Code's own folder: $CLAUDE_CONFIG_DIR, else ~/.claude (%USERPROFILE%\.claude on Windows).
//   sessions/        Claude Code's list of live sessions (busy/idle)
//   session-status/  what this mod's hooks record per session
//   projects/        transcripts, read for each session's title
let home = ''
async function dir($: any, sub: string) {
  home ||=
    (await $.env.get('CLAUDE_CONFIG_DIR')) ||
    `${(await $.env.get('HOME')) || (await $.env.get('USERPROFILE'))}/.claude`
  return `${home}/${sub}`
}

const rows = atom({ plugin: 'session-status', key: 'rows' } as const, [], { shape: 'rows-1' })

const LOOK: Record<string, { icon: string; label: string; color: string }> = {
  permission: { icon: '●', label: 'Needs permission', color: 'warning' },
  question: { icon: '●', label: 'Asking you', color: 'warning' },
  running: { icon: '●', label: 'Running', color: 'success' },
  interrupted: { icon: '❚❚', label: 'Interrupted', color: 'suggestion' },
  error: { icon: '✕', label: 'Error', color: 'error' },
  done: { icon: '✓', label: 'Finished', color: 'success' },
  new: { icon: '○', label: 'Idle, no prompt yet', color: 'inactive' },
  ended: { icon: '■', label: 'Ended', color: 'inactive' },
}
const ORDER = Object.keys(LOOK)

type Rec = { state: string; at: number; cwd?: string }
const titles = new Map<string, { title: string; at: number }>()
const ASKS_PERSON = new Set(['AskUserQuestion', 'ExitPlanMode'])

// Engine events, not classic.* ones: the built-in security plugin answers those first.
async function record($: any, state: string, sid?: string) {
  try {
    const id: string = sid ?? (await $.session.id())
    const rec: Rec = { state, at: await $.clock.now(), cwd: await $.session.cwd() }
    await $.fs.write(`${await dir($, 'session-status')}/${id}.json`, JSON.stringify(rec))
    void refresh($)
  } catch {}
}

// The VS Code tab dots: tab-dots/patch.mjs changes the installed Claude Code extension.
// Run at each session start so the dots come back after the extension updates itself.
async function tabDots($: any) {
  try {
    // cwd is the plugin's own folder, never the project: a project must not be able to supply "node".
    const { stdout } = await $.process.run(['node', `${$.plugin.root}/tab-dots/patch.mjs`], {
      cwd: $.plugin.root,
      timeoutMs: 20_000,
    })
    if (/: patched/.test(stdout)) $.ui.toast('Tab dots applied. Reload the VS Code window to see them.')
  } catch {} // no Node.js on PATH: the pane still works, the tabs keep their plain logo
}

export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'sessions', description: 'Live status of every Claude Code session' })
    // session.start also runs on a hot reload: keep what is already recorded.
    const id = await $.session.id()
    if (!(await $.fs.exists(`${await dir($, 'session-status')}/${id}.json`))) await record($, 'new', id)
    void refresh($)
    $.clock.every(3000, () => refresh($))
    if (options.tab_dots !== false) void tabDots($)
    return next(e)
  })
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await record($, 'running')
    return next(e)
  })
  on('tool.call', async ($, e, next) => {
    const main = e.agentId === undefined
    if (main && ASKS_PERSON.has(e.tool)) await record($, 'question')
    const ran = await next(e)
    if (main) await record($, 'running')
    return ran
  })
  on('tool.check', async ($, e, next) => {
    const verdict = await next(e)
    if (verdict.decision === 'ask') await record($, 'permission')
    return verdict
  })
  on('session.stop', async ($, e, next) => {
    await record($, 'interrupted')
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined)
      await record($, e.isAborted ? 'interrupted' : e.reason === 'error' || e.reason === 'refusal' ? 'error' : 'done')
    return next(e)
  })
  on('session.end', async ($, e, next) => {
    // /clear keeps the tab open with a fresh session.
    if (e.reason !== 'clear') await record($, 'ended', e.sessionId)
    return next(e)
  })

  on('command.run', { command: 'sessions' }, async $ => {
    await refresh($)
    await $.ui.open({ id: PANE, title: 'Sessions' })
    return { text: 'Sessions pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const list = await read($, rows)
    const now = Date.now()
    return (
      <Box flexDirection="column">
        {list.length === 0 && <Text dimColor>No sessions found.</Text>}
        {list.map(r => {
          const look = LOOK[r.state] ?? LOOK.new!
          return (
            <Box flexDirection="row" gap={1}>
              <Text color={look.color}>{look.icon}</Text>
              <Text bold>{look.label.padEnd(18)}</Text>
              <Text>{r.title}</Text>
              <Text dimColor>
                · {r.project} · {ago(now - r.since)}
              </Text>
            </Box>
          )
        })}
      </Box>
    )
  })
}

let busy = false
async function refresh($: any) {
  if (busy) return
  busy = true
  try {
    const now: number = await $.clock.now()
    const STATUS = await dir($, 'session-status')
    const REGISTRY = await dir($, 'sessions')
    const recs = new Map<string, Rec>()
    for (const f of await list($, STATUS)) {
      const r = await json<Rec>($, `${STATUS}/${f.name}`)
      if (r) recs.set(f.name.replace(/\.json$/, ''), r)
    }

    const out: Row[] = []
    const live = new Set<string>()
    for (const f of await list($, REGISTRY)) {
      const s = await json<any>($, `${REGISTRY}/${f.name}`)
      if (!s?.sessionId || s.kind !== 'interactive') continue
      live.add(s.sessionId)
      const rec = recs.get(s.sessionId)
      out.push({
        id: s.sessionId,
        state: merge(s.status, rec),
        title: await title($, s.sessionId, s.cwd, s.name, now),
        project: base(s.cwd),
        since: rec && rec.at > s.statusUpdatedAt ? rec.at : s.statusUpdatedAt ?? s.startedAt,
      })
    }
    // Sessions closed in the last day: no registry entry any more.
    for (const [id, rec] of recs) {
      if (live.has(id) || now - rec.at > DAY) continue
      out.push({
        id,
        state: 'ended',
        title: await title($, id, rec.cwd ?? '', id.slice(0, 8), now),
        project: base(rec.cwd ?? ''),
        since: rec.at,
      })
    }

    out.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || b.since - a.since)
    await update($, rows, () => out)
  } finally {
    busy = false
  }
}

// Registry knows busy vs idle; the hook record says why.
function merge(status: string, rec?: Rec): string {
  const s = rec?.state
  if (s === 'ended' || s === 'permission' || s === 'question') return s
  if (status === 'busy') return 'running'
  if (s === 'running') return 'interrupted' // idle without a turn end: stopped mid-turn
  if (s === 'done' || s === 'error' || s === 'interrupted') return s
  return 'new'
}

async function title($: any, id: string, cwd: string, fallback: string, now: number) {
  const hit = titles.get(id)
  if (hit && now - hit.at < 30_000) return hit.title
  const path = `${await dir($, 'projects')}/${cwd.replace(/[^a-zA-Z0-9]/g, '-')}/${id}.jsonl`
  let t = hit?.title ?? fallback
  try {
    const { size } = await $.fs.stat(path)
    const offset = Math.max(0, size - 512 * 1024)
    const tail: string = await $.fs.read(path, { offset, length: size - offset })
    const all = [...tail.matchAll(/"aiTitle":("(?:[^"\\]|\\.)*")/g)]
    if (all.length) t = JSON.parse(all[all.length - 1]![1]!)
  } catch {}
  t = clean(t)
  titles.set(id, { title: t, at: now })
  return t
}

async function list($: any, dir: string) {
  try {
    return ((await $.fs.list(dir)) as { name: string; kind: string }[]).filter(
      f => f.kind === 'file' && f.name.endsWith('.json'),
    )
  } catch {
    return []
  }
}

async function json<T>($: any, path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await $.fs.read(path))
  } catch {
    return undefined
  }
}

// Titles and folder names come from transcripts and other sessions: control characters
// (terminal escape codes among them) are never drawn, and the text is kept short.
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').slice(0, 120)
const base = (p: string) => clean(p.split(/[\\/]/).filter(Boolean).pop() ?? p)
function ago(ms: number) {
  const m = Math.round(ms / 60000)
  return m < 1 ? 'now' : m < 60 ? `${m}m` : `${Math.round(m / 60)}h`
}
