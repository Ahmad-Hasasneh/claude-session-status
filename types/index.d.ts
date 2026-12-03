export type Row = { id: string; state: string; title: string; project: string; since: number }

declare module 'claude-code' {
  interface PluginState {
    'session-status': { rows: Shaped<Row[]> }
  }
}
