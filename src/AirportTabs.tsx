import { useState } from 'react'
import { newAirport, type Workspace } from './model'
import type { Action } from './store'

interface Props {
  ws: Workspace
  currentId: string
  select: (id: string) => void
  dispatch: (a: Action) => void
}

/** One tab per airport. Double-click a tab to rename it; hover for ✕ to remove it. */
export function AirportTabs({ ws, currentId, select, dispatch }: Props) {
  const [renaming, setRenaming] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  const startRename = (id: string, name: string) => { setRenaming(id); setDraft(name) }
  const commit = () => {
    const id = renaming
    const name = draft.trim()
    setRenaming(null)
    if (!id || !name) return
    dispatch({ type: 'edit', fn: (w) => ({ ...w, airports: w.airports.map((a) => (a.id === id ? { ...a, name } : a)) }) })
  }
  const add = () => {
    const ap = newAirport(`Airport ${ws.airports.length + 1}`)
    dispatch({ type: 'edit', fn: (w) => ({ ...w, airports: [...w.airports, ap] }) })
    select(ap.id)
    startRename(ap.id, ap.name)
  }
  const remove = (id: string, name: string) => {
    if (ws.airports.length < 2) return
    if (!window.confirm(`Remove ${name} and all its stands and flights? (Undo can bring it back.)`)) return
    const rest = ws.airports.filter((a) => a.id !== id)
    dispatch({ type: 'edit', fn: (w) => ({ ...w, airports: w.airports.filter((a) => a.id !== id) }) })
    if (id === currentId) select(rest[0].id)
  }

  return (
    <nav className="tabs">
      {ws.airports.map((a) =>
        renaming === a.id ? (
          <input
            key={a.id}
            className="tab-input"
            value={draft}
            autoFocus
            maxLength={24}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit()
              if (e.key === 'Escape') setRenaming(null)
            }}
          />
        ) : (
          <div
            key={a.id}
            className={'tab' + (a.id === currentId ? ' active' : '')}
            onClick={() => select(a.id)}
            onDoubleClick={() => startRename(a.id, a.name)}
            title="Double-click to rename"
          >
            {a.name}
            <span className="tab-count">{a.flights.length}</span>
            {ws.airports.length > 1 && (
              <button
                className="tab-x"
                title={`Remove ${a.name}`}
                onClick={(e) => { e.stopPropagation(); remove(a.id, a.name) }}
              >
                ✕
              </button>
            )}
          </div>
        ),
      )}
      <button className="tab tab-add" onClick={add} title="Add an airport (starts with the default stand layout)">+ Airport</button>
    </nav>
  )
}
