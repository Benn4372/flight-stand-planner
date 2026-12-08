import { useState, type PointerEvent as RPointerEvent, type RefObject } from 'react'
import { Flag } from './Flag'
import {
  LEVELS, cycleOf, countryOf, fits, fmtClock, fmtDur, uid,
  type Flight, type Level, type Occurrence, type Plan, type Stand,
} from './model'
import type { Action } from './store'

export const ROW_H = 54
export const LABEL_W = 168

export interface DragPreview {
  flight: Flight
  standId: string
  start: number
  valid: boolean
}

interface Props {
  plan: Plan
  occ: Map<string, Occurrence[]>
  length: number
  ppm: number
  selectedId: string | null
  draggingId: string | null
  preview: DragPreview | null
  scrollRef: RefObject<HTMLDivElement | null>
  dispatch: (a: Action) => void
  onChipDown: (e: RPointerEvent, flight: Flight, k: number) => void
}

export function Timeline({ plan, occ, length, ppm, selectedId, draggingId, preview, scrollRef, dispatch, onChipDown }: Props) {
  const [editing, setEditing] = useState<string | null>(null)
  const dragFlight = draggingId ? plan.flights.find((f) => f.id === draggingId) : null
  const width = length * ppm

  const ticks: number[] = []
  const tickStep = ppm >= 4 ? 15 : ppm >= 2 ? 30 : 60
  for (let t = 0; t <= length; t += tickStep) ticks.push(t)

  const addStand = () => {
    const used = new Set(plan.stands.map((s) => s.name))
    let n = plan.stands.length + 1
    while (used.has(String(n))) n++
    const last = plan.stands[plan.stands.length - 1]
    const stand: Stand = { id: uid(), name: String(n), level: last?.level ?? 'C' }
    dispatch({ type: 'edit', fn: (p) => ({ ...p, stands: [...p.stands, stand] }) })
    setEditing(stand.id)
  }

  return (
    <div className="tl-scroll" ref={scrollRef}>
      <div className="tl-inner" style={{ width: LABEL_W + width }}>
        <div className="tl-ruler-row">
          <div className="tl-corner">Stand</div>
          <div className="tl-ruler" style={{ width }}>
            {ticks.map((t) => (
              <div key={t} className={'tick' + (t % 60 === 0 ? ' hour' : '')} style={{ left: t * ppm }}>
                {t % 60 === 0 || ppm >= 3 ? <span>{fmtClock(t)}</span> : null}
              </div>
            ))}
          </div>
        </div>

        {plan.stands.map((stand, i) => {
          const list = occ.get(stand.id) ?? []
          const noFit = dragFlight && !fits(dragFlight.level, stand.level)
          return (
            <div className="tl-row" key={stand.id} style={{ height: ROW_H }}>
              <StandLabel
                stand={stand}
                index={i}
                count={plan.stands.length}
                editing={editing === stand.id}
                setEditing={(on) => setEditing(on ? stand.id : null)}
                dispatch={dispatch}
              />
              <div
                className={'tl-lane' + (noFit ? ' no-fit' : '')}
                data-lane={stand.id}
                style={{ width, backgroundSize: `${60 * ppm}px 100%, ${15 * ppm}px 100%` }}
              >
                {list.map((o) => (
                  <Chip
                    key={o.flight.id + ':' + o.k}
                    o={o}
                    ppm={ppm}
                    selected={o.flight.id === selectedId}
                    dimmed={o.flight.id === draggingId}
                    onPointerDown={(e) => onChipDown(e, o.flight, o.k)}
                  />
                ))}
                {preview && preview.standId === stand.id && <PreviewChips p={preview} ppm={ppm} />}
              </div>
            </div>
          )
        })}

        <div className="tl-row tl-add-row">
          <div className="stand-label">
            <button className="btn ghost small" onClick={addStand}>+ Add stand</button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Chip({ o, ppm, selected, dimmed, onPointerDown }: {
  o: Occurrence; ppm: number; selected: boolean; dimmed: boolean
  onPointerDown: (e: RPointerEvent) => void
}) {
  const f = o.flight
  const w = Math.max(f.ground * ppm, 6)
  const cls = ['chip', `lvl-${f.level}`]
  if (o.k > 0) cls.push('repeat')
  if (o.overlapMin > 0) cls.push('clash')
  if (o.badLevel) cls.push('bad-level')
  if (selected) cls.push('selected')
  if (dimmed) cls.push('dimmed')
  const tip = [
    `${f.code} · ${f.airport} · plane ${f.level}`,
    `Arrives ${fmtClock(o.start)}, leaves ${fmtClock(o.end)} (${fmtDur(f.ground)} on stand)`,
    `Away ${fmtDur(f.trip)} · back every ${fmtDur(cycleOf(f))}`,
    o.k > 0 ? `Return visit #${o.k}` : '',
    o.overlapMin > 0 ? `⚠ Overlaps ${o.overlapWith.join(', ')} by ${fmtDur(o.overlapMin)}` : '',
    o.badLevel ? `⚠ Plane ${f.level} is too big for this stand` : '',
  ].filter(Boolean).join('\n')
  return (
    <div className={cls.join(' ')} style={{ left: o.start * ppm, width: w }} title={tip} onPointerDown={onPointerDown}>
      {w > 22 && <Flag country={countryOf(f)} size={16} />}
      {w > 40 && (
        <div className="chip-text">
          <div className="chip-l1">
            <span className="chip-code">{f.code}</span>
            {w > 78 && <span className="chip-lvl">{f.level}</span>}
          </div>
          <div className="chip-l2">
            {f.airport}{w > 110 && <> · {fmtDur(f.ground)} / {fmtDur(f.trip)}</>}
          </div>
        </div>
      )}
      {(o.overlapMin > 0 || o.badLevel) && <span className="chip-warn">!</span>}
    </div>
  )
}

function PreviewChips({ p, ppm }: { p: DragPreview; ppm: number }) {
  const cyc = Math.max(cycleOf(p.flight), 1)
  return (
    <>
      {[0, 1].map((k) => (
        <div
          key={k}
          className={'chip preview ' + (p.valid ? `lvl-${p.flight.level}` : 'invalid')}
          style={{ left: (p.start + k * cyc) * ppm, width: Math.max(p.flight.ground * ppm, 6) }}
        >
          {k === 0 && <span className="chip-code">{p.valid ? fmtClock(p.start) : 'Too big'}</span>}
        </div>
      ))}
    </>
  )
}

function StandLabel({ stand, index, count, editing, setEditing, dispatch }: {
  stand: Stand; index: number; count: number; editing: boolean
  setEditing: (on: boolean) => void; dispatch: (a: Action) => void
}) {
  const [name, setName] = useState(stand.name)
  const update = (patch: Partial<Stand>) =>
    dispatch({ type: 'edit', fn: (p) => ({ ...p, stands: p.stands.map((s) => (s.id === stand.id ? { ...s, ...patch } : s)) }) })
  const move = (d: number) =>
    dispatch({
      type: 'edit',
      fn: (p) => {
        const arr = [...p.stands]
        const [s] = arr.splice(index, 1)
        arr.splice(index + d, 0, s)
        return { ...p, stands: arr }
      },
    })
  const remove = () =>
    dispatch({
      type: 'edit',
      fn: (p) => ({
        ...p,
        stands: p.stands.filter((s) => s.id !== stand.id),
        flights: p.flights.map((f) => (f.placement?.standId === stand.id ? { ...f, placement: null } : f)),
      }),
    })
  const commitName = () => {
    const n = name.trim()
    if (n && n !== stand.name) update({ name: n })
    else setName(stand.name)
  }

  if (!editing) {
    return (
      <div className="stand-label" onClick={() => { setName(stand.name); setEditing(true) }} title="Click to edit stand">
        <span className="stand-name">{stand.name}</span>
        <span className={`lvl-badge lvl-${stand.level}`}>{stand.level}</span>
      </div>
    )
  }
  return (
    <div className="stand-label editing">
      <input
        className="stand-input"
        value={name}
        autoFocus
        maxLength={6}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { commitName(); setEditing(false) }
          if (e.key === 'Escape') { setName(stand.name); setEditing(false) }
        }}
      />
      <select className="stand-level" value={stand.level} onChange={(e) => update({ level: e.target.value as Level })} title="Stand level">
        {LEVELS.map((l) => <option key={l}>{l}</option>)}
      </select>
      <div className="stand-tools">
        <button className="icon-btn" disabled={index === 0} onClick={() => move(-1)} title="Move up">↑</button>
        <button className="icon-btn" disabled={index === count - 1} onClick={() => move(1)} title="Move down">↓</button>
        <button className="icon-btn danger" onClick={remove} title="Delete stand">✕</button>
        <button className="icon-btn" onClick={() => setEditing(false)} title="Done">✓</button>
      </div>
    </div>
  )
}
