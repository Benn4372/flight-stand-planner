import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { AirportTabs } from './AirportTabs'
import { FlightPanel } from './FlightPanel'
import { LABEL_W, Timeline, type DragPreview } from './Timeline'
import {
  SNAP, computeStands, copyFlights, cycleOf, fits, fmtDur, resolveStart, timelineLength, toWorkspace,
  type EditAction, type Flight, type Plan, type Workspace,
} from './model'
import { fileName, useWorkspaceStore, writePlanFile } from './store'

const CURRENT_KEY = 'fsp.current'

/** Which airport differs between two workspaces (to follow an undo to the right tab). */
function changedAirport(a: Workspace, b: Workspace): string | null {
  for (const ap of b.airports) {
    const before = a.airports.find((x) => x.id === ap.id)
    if (!before || JSON.stringify(before) !== JSON.stringify(ap)) return ap.id
  }
  return null
}

interface Drag {
  flight: Flight
  /** Which visit was grabbed (0 = first) and how far into it, in seconds. */
  k: number
  offsetSec: number
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
  preview: DragPreview | null
  overUnplace: boolean
}

export default function App() {
  const { ws, past, dirty, savedAt, dispatch: wsDispatch } = useWorkspaceStore()
  const [currentId, setCurrentId] = useState<string>(() => localStorage.getItem(CURRENT_KEY) ?? '')
  const plan: Plan = ws.airports.find((a) => a.id === currentId) ?? ws.airports[0]
  useEffect(() => { localStorage.setItem(CURRENT_KEY, plan.id) }, [plan.id])

  /** Edits from the board and panels apply to the airport on screen. */
  const dispatch = useCallback((a: EditAction) => {
    const id = plan.id
    wsDispatch({ type: 'edit', fn: (w) => ({ ...w, airports: w.airports.map((ap) => (ap.id === id ? a.fn(ap) : ap)) }) })
  }, [plan.id, wsDispatch])
  const [zoom, setZoom] = useState(0)
  const pps = 2 ** zoom
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const views = useMemo(() => computeStands(plan), [plan])
  const length = timelineLength(plan.flights)
  const stats = useMemo(() => {
    let clashes = 0, lost = 0, bad = 0
    for (const v of views.values()) for (const o of v.occ) {
      if (o.overlapSec > 0) { clashes++; lost += o.lost }
      if (o.problem && o.k === 0) bad++
    }
    return { clashes, lost, bad, placed: plan.flights.filter((f) => f.placement).length }
  }, [views, plan.flights])

  const fit = () => {
    const el = scrollRef.current
    if (!el) return
    const target = (el.clientWidth - LABEL_W - 16) / length
    setZoom(Math.min(3, Math.max(-4, Math.floor(Math.log2(target) * 4) / 4)))
  }

  const flash = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3000)
  }

  /* ---------- drag & drop ---------- */

  const updateDrag = useCallback((d: Drag) => { dragRef.current = d; setDrag(d) }, [])

  const locate = useCallback((d: Drag): Drag => {
    const el = document.elementFromPoint(d.x, d.y) as HTMLElement | null
    const lane = el?.closest('[data-lane]') as HTMLElement | null
    if (lane) {
      const rect = lane.getBoundingClientRect()
      const cyc = Math.max(cycleOf(d.flight), 1)
      const raw = (d.x - rect.left) / pps - d.offsetSec - d.k * cyc
      const stand = plan.stands.find((s) => s.id === lane.dataset.lane)!
      const start = resolveStart(plan, d.flight, stand.id, Math.max(0, Math.round(raw / SNAP) * SNAP))
      const problem = stand.locked ? 'Locked' : !fits(d.flight.level, stand.level) ? 'Too big' : null
      return { ...d, preview: { flight: d.flight, standId: stand.id, start, problem }, overUnplace: false }
    }
    return { ...d, preview: null, overUnplace: !!el?.closest('[data-unplace]') }
  }, [plan, pps])

  // Latest values for the window listeners, which live outside React's render cycle.
  const locateRef = useRef(locate)
  useLayoutEffect(() => { locateRef.current = locate })

  const finishDrag = (d: Drag) => {
    if (!d.active) {
      setCreating(false)
      setSelectedId(d.flight.id)
      return
    }
    if (d.preview) {
      if (d.preview.problem) {
        flash(d.preview.problem === 'Locked' ? 'That stand is locked' : `Plane ${d.flight.level} is too big for that stand`)
        return
      }
      const { standId, start } = d.preview
      dispatch({
        type: 'edit',
        fn: (p) => ({ ...p, flights: p.flights.map((f) => (f.id === d.flight.id ? { ...f, placement: { standId, start } } : f)) }),
      })
    } else if (d.overUnplace && d.flight.placement) {
      dispatch({ type: 'edit', fn: (p) => ({ ...p, flights: p.flights.map((f) => (f.id === d.flight.id ? { ...f, placement: null } : f)) }) })
    }
  }
  const finishRef = useRef(finishDrag)
  useLayoutEffect(() => { finishRef.current = finishDrag })

  const beginDrag = (e: RPointerEvent, flight: Flight, k: number, offsetSec: number) => {
    if (e.button !== 0) return
    e.preventDefault()
    updateDrag({
      flight, k, offsetSec, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
      active: false, preview: null, overUnplace: false,
    })
    const move = (ev: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const moved = Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) > 4
      updateDrag(locateRef.current({ ...d, x: ev.clientX, y: ev.clientY, active: d.active || moved }))
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', key)
    }
    const up = () => {
      stop()
      const d = dragRef.current
      dragRef.current = null
      setDrag(null)
      if (d) finishRef.current(d)
    }
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') { stop(); dragRef.current = null; setDrag(null) }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', key)
  }

  const onChipDown = (e: RPointerEvent, flight: Flight, k: number) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const offset = (e.clientX - rect.left) / pps
    beginDrag(e, flight, k, Math.min(offset, flight.ground))
  }
  const onItemDown = (e: RPointerEvent, flight: Flight) => {
    if ((e.target as HTMLElement).closest('button, input, select')) return
    beginDrag(e, flight, 0, flight.ground / 2)
  }

  // Scroll the timeline while dragging near its edges.
  const active = !!drag?.active
  useEffect(() => {
    if (!active) return
    let raf = 0
    const tick = () => {
      const d = dragRef.current
      const el = scrollRef.current
      if (d && el) {
        const r = el.getBoundingClientRect()
        const inside = d.x > r.left && d.x < r.right && d.y > r.top && d.y < r.bottom
        if (inside) {
          const edge = 48, speed = 14
          let dx = 0, dy = 0
          if (d.x > r.right - edge) dx = speed
          else if (d.x < r.left + 168 + edge && el.scrollLeft > 0) dx = -speed
          if (d.y > r.bottom - edge) dy = speed
          else if (d.y < r.top + 32 + edge && el.scrollTop > 0) dy = -speed
          if (dx || dy) {
            el.scrollLeft += dx
            el.scrollTop += dy
            updateDrag(locate(d))
          }
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [active, locate, updateDrag])

  const copyFrom = (sourceId: string) => {
    const source = ws.airports.find((a) => a.id === sourceId)
    if (!source) return
    const r = copyFlights(source, plan)
    if (r.added) dispatch({ type: 'edit', fn: () => r.plan })
    const parts = [`Copied ${r.added} flight${r.added === 1 ? '' : 's'} from ${source.name}`]
    if (r.added) parts.push(`${r.placed} kept their stand`)
    if (r.skipped) parts.push(`${r.skipped} already here`)
    flash(parts.join(' · '))
  }

  /* ---------- undo / save / import ---------- */

  const undo = useCallback(() => {
    if (!past.length) return
    const id = changedAirport(ws, past[past.length - 1])
    wsDispatch({ type: 'undo' })
    if (id) setCurrentId(id)
  }, [past, ws, wsDispatch])

  const save = async () => {
    wsDispatch({ type: 'saved', at: Date.now() })
    const where = await writePlanFile(ws)
    if (where === 'file') flash(`Saved to browser and ${fileName() ?? 'file'}`)
    else if (where === 'download') flash('Saved to browser and downloaded flight-plan.json')
    else flash('Saved to browser (file save cancelled)')
  }

  const importFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text())
      const loaded = toWorkspace(parsed)
      if (!loaded) throw new Error('bad')
      wsDispatch({ type: 'load', ws: loaded })
      setSelectedId(null)
      flash(`Loaded ${file.name}. Press Save to keep it.`)
    } catch {
      flash("That file isn't a flight plan.")
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, select, textarea')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo() }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); document.getElementById('save-btn')?.click() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])

  const savedLabel = savedAt
    ? `Saved ${new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : 'Never saved'

  return (
    <div className={'app' + (drag?.active ? ' dragging' : '')}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            <i /><i /><i />
          </span>
          <h1>Stand Planner</h1>
        </div>

        <div className="stats">
          <span><b>{plan.flights.length}</b> flights</span>
          <span><b>{stats.placed}</b> on stands</span>
          <span className={stats.clashes ? 'bad' : ''}>
            <b>{stats.clashes ? fmtDur(stats.lost) : '0'}</b> {stats.clashes ? 'lost to clashes' : 'clashes'}
          </span>
          {stats.bad > 0 && <span className="bad"><b>{stats.bad}</b> on locked or too-small stands</span>}
        </div>

        <div className="actions">
          <label className="zoom" title="Zoom">
            <span>Zoom</span>
            <input type="range" min={-4} max={3} step={0.25} value={zoom} onChange={(e) => setZoom(+e.target.value)} />
          </label>
          <button className="btn ghost small" onClick={fit} title="Fit the whole timeline on screen">Fit</button>
          <button className="btn ghost" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z). History clears when you save.">
            ↶ Undo
          </button>
          <button className="btn ghost" onClick={() => fileInput.current?.click()} title="Load a saved .json plan">Import</button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = '' }}
          />
          <div className="save-wrap">
            <button id="save-btn" className={'btn primary' + (dirty ? ' dirty' : '')} onClick={save} title="Save a checkpoint to the browser and a .json file (Ctrl+S)">
              Save
            </button>
            <span className="save-state">{dirty ? 'Unsaved changes' : savedLabel}</span>
          </div>
        </div>
      </header>

      <AirportTabs
        ws={ws}
        currentId={plan.id}
        select={(id) => { setCurrentId(id); setSelectedId(null); setCreating(false) }}
        dispatch={wsDispatch}
      />

      <main className="main">
        <section className="board">
          <Timeline
            plan={plan}
            views={views}
            length={length}
            pps={pps}
            selectedId={selectedId}
            draggingId={drag?.active ? drag.flight.id : null}
            preview={drag?.active ? drag.preview : null}
            scrollRef={scrollRef}
            dispatch={dispatch}
            onChipDown={onChipDown}
          />
          <Legend />
        </section>
        <FlightPanel
          plan={plan}
          selectedId={selectedId}
          creating={creating}
          setSelected={setSelectedId}
          setCreating={setCreating}
          dispatch={dispatch}
          onItemDown={onItemDown}
          unplaceHover={!!drag?.active && drag.overUnplace && !!drag.flight.placement}
          otherAirports={ws.airports.filter((a) => a.id !== plan.id).map((a) => ({ id: a.id, name: a.name, count: a.flights.length }))}
          copyFrom={copyFrom}
        />
      </main>

      {drag?.active && !drag.preview && (
        <div className={`drag-ghost lvl-${drag.flight.level}`} style={{ left: drag.x + 12, top: drag.y + 12 }}>
          {drag.flight.code} · {drag.flight.airport}
          {drag.overUnplace && drag.flight.placement ? ' · remove from stand' : ''}
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

function Legend() {
  return (
    <footer className="legend">
      <span className="legend-levels">
        Plane / stand level
        {(['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const).map((l) => <span key={l} className={`lvl-badge lvl-${l}`}>{l}</span>)}
      </span>
      <span><i className="sw sw-repeat" /> Return visit</span>
      <span><i className="sw sw-blocked" /> Blocked by an overlapping stand</span>
      <span><i className="sw sw-clash" /> Clash, time lost</span>
      <span className="muted">Each stand shows one full round, until every flight on it has come back.</span>
    </footer>
  )
}
