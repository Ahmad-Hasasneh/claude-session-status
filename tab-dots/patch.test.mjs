// Runs patch.mjs against a made-up extension that holds only the strings the patch anchors on.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('./patch.mjs', import.meta.url))
const ORIGINAL =
  'function pick(e,t,n){if(e?.hasPendingPermissions)return"pending";if(n)return"done";return"plain"}' +
  'var icons={pending:"claude-logo-pending.svg",done:"claude-logo-done.svg",plain:"claude-logo.svg"};' +
  'class Panel{applyTabIcon(){if(!this.panelTab)return;this.set(pick(this.a,this.tabBadgeAnchor,this.c))}' +
  'open(q,r,b){let p=q.join(r,"resources","claude-logo.svg");b.iconPath={light:p,dark:p}}}'

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tab-dots-'))
  const ext = path.join(root, 'anthropic.claude-code-9.9.9')
  fs.mkdirSync(path.join(ext, 'resources'), { recursive: true })
  fs.writeFileSync(path.join(ext, 'extension.js'), ORIGINAL)
  fs.writeFileSync(
    path.join(ext, 'resources/claude-logo.svg'),
    '<svg><title>Claude</title><path fill="#D97757" d="M0 0"></path></svg>',
  )
  return { root, ext, file: path.join(ext, 'extension.js') }
}
const run = (root, ...args) =>
  execFileSync(process.execPath, [SCRIPT, ...args], { env: { ...process.env, EXT_ROOT: root }, encoding: 'utf8' })

test('patches once, stays valid JavaScript, and undoes cleanly', () => {
  const { root, ext, file } = fixture()

  assert.match(run(root), /: patched/)
  const patched = fs.readFileSync(file, 'utf8')
  assert.match(patched, /state==="running"\)return"running"/)
  assert.match(patched, /claude-tint-error\.svg/)
  execFileSync(process.execPath, ['--check', file]) // throws on a syntax error
  const running = fs.readFileSync(path.join(ext, 'resources/claude-tint-running.svg'), 'utf8')
  assert.match(running, /fill="#22C55E"/)
  assert.match(running, /<animate /)

  assert.match(run(root), /already patched/)
  assert.equal(fs.readFileSync(file, 'utf8'), patched)

  assert.match(run(root, '--undo'), /restored/)
  assert.equal(fs.readFileSync(file, 'utf8'), ORIGINAL)
  assert.deepEqual(fs.readdirSync(path.join(ext, 'resources')), ['claude-logo.svg'])
})

test('a build whose code changed is left alone', () => {
  const { root, file } = fixture()
  fs.writeFileSync(file, 'function other(){return"plain"}')
  assert.match(run(root), /skipped/)
  assert.equal(fs.readFileSync(file, 'utf8'), 'function other(){return"plain"}')
})
