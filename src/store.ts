import { useEffect, useReducer } from 'react'
import { emptyWorkspace, toWorkspace, type Workspace } from './model'

const WORKING_KEY = 'fsp.working'
const SAVED_KEY = 'fsp.saved'
const MAX_HISTORY = 300

interface State {
  ws: Workspace
  /** Undo stack. Cleared on save, so you can't undo past a save. */
  past: Workspace[]
  savedJson: string | null
  savedAt: number | null
}

export type Action =
  | { type: 'edit'; fn: (w: Workspace) => Workspace }
  | { type: 'undo' }
  | { type: 'saved'; at: number }
  | { type: 'load'; ws: Workspace }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'edit': {
      const next = a.fn(s.ws)
      if (next === s.ws) return s
      return { ...s, ws: next, past: [...s.past, s.ws].slice(-MAX_HISTORY) }
    }
    case 'undo':
      if (!s.past.length) return s
      return { ...s, ws: s.past[s.past.length - 1], past: s.past.slice(0, -1) }
    case 'saved':
      return { ...s, past: [], savedJson: JSON.stringify(s.ws), savedAt: a.at }
    case 'load':
      return { ...s, ws: a.ws, past: [...s.past, s.ws].slice(-MAX_HISTORY) }
  }
}

function readJson(key: string): { ws: Workspace; at?: number } | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // Older versions stored { plan }, newer store { ws }.
    const ws = toWorkspace(parsed.ws ?? parsed.plan)
    if (ws) return { ws, at: parsed.at }
  } catch {
    /* ignore corrupt storage */
  }
  return null
}

function init(): State {
  const saved = readJson(SAVED_KEY)
  const working = readJson(WORKING_KEY)
  const ws = working?.ws ?? saved?.ws ?? emptyWorkspace()
  return {
    ws,
    past: [],
    savedJson: saved ? JSON.stringify(saved.ws) : null,
    savedAt: saved?.at ?? null,
  }
}

export function useWorkspaceStore() {
  const [state, dispatch] = useReducer(reducer, undefined, init)

  // Keep the working copy in the browser so a refresh never loses work.
  useEffect(() => {
    localStorage.setItem(WORKING_KEY, JSON.stringify({ ws: state.ws }))
  }, [state.ws])

  useEffect(() => {
    if (state.savedAt && state.savedJson) {
      localStorage.setItem(SAVED_KEY, JSON.stringify({ ws: JSON.parse(state.savedJson), at: state.savedAt }))
    }
  }, [state.savedAt, state.savedJson])

  const dirty = state.savedJson !== JSON.stringify(state.ws)
  return { ...state, dirty, dispatch }
}

/* ---------- saving to a file on disk ---------- */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fileHandle: any = null

export async function writePlanFile(plan: Workspace): Promise<'file' | 'download' | 'cancelled'> {
  const json = JSON.stringify(plan, null, 2)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      if (!fileHandle) {
        fileHandle = await w.showSaveFilePicker({
          suggestedName: 'flight-plan.json',
          types: [{ description: 'Flight plan', accept: { 'application/json': ['.json'] } }],
        })
      }
      const writable = await fileHandle.createWritable()
      await writable.write(json)
      await writable.close()
      return 'file'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
      fileHandle = null
    }
  }
  downloadJson(json, 'flight-plan.json')
  return 'download'
}

export function fileName(): string | null {
  return fileHandle?.name ?? null
}

export function downloadJson(json: string, name: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
