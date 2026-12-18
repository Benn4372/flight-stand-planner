import { Fragment, useEffect, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type RefObject } from 'react'
import { Flag } from './Flag'
import { countryOf } from './geo'
import {
  LEVELS, canUse, cycleOf, fmtClock, rangeOf, sizesOf, takesAllUpTo, fmtDur, loopsMatch, uid,
  type EditAction, type Flight, type Level, type Plan, type Stand, type StandView, type Visit,
} from './model'

export const ROW_H = 54
export const LABEL_W = 168
const NL = String.fromCharCode(10)
const TICK_STEPS = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]

export interface DragPreview {
  flight: Flight
  standId: string
  start: number
  /** Why the flight can't go here ("Locked", "Too big"), or null if it can. */
  problem: string | null
  /** Change to the airport's landings per hour and hold time per hour if dropped here. */
  landingsDelta: number
  waitDelta: number
  /** Its loop fits with everything on this stand: nobody ever has to hold. */
  match: boolean
}

interface Props {
  plan: Plan
  views: Map<string, StandView>
  length: number
  pps: number
  selectedId: string | null
  draggingId: string | null
  preview: DragPreview | null
  scrollRef: RefObject<HTMLDivElement | null>
  dispatch: (a: EditAction) => void
  onChipDown: (e: RPointerEvent, flight: Flight, anchor: number) => void
}

export function Timeline({ plan, views, length, pps, selectedId, draggingId, preview, scrollRef, dispatch, onChipDown }: Props) {
  const [editing, setEditing] = useState<{ id: string; rect: DOMRect } | null>(null)
  const dragFlight = draggingId ? plan.flights.find((f) => f.id === draggingId) : null
  const width = length * pps
  const nameOf = (id: string) => plan.stands.find((s) => s.id === id)?.name

  // Pick tick spacing (in seconds) that stays readable at the current zoom.
  const minor = TICK_STEPS.find((t) => t * pps >= 14) ?? 3600
  const major = TICK_STEPS.find((t) => t * pps >= 72 && t % minor === 0) ?? 3600
  const ticks: number[] = []
  for (let t = 0; t <= length; t += minor) ticks.push(t)

  const updateStand = (id: string, patch: Partial<Stand>) =>
    dispatch({ type: 'edit', fn: (p) => ({ ...p, stands: p.stands.map((s) => (s.id === id ? { ...s, ...patch } : s)) }) })

  /** Bring a stand's row into view once it has moved to its sorted place. */
  const reveal = (id: string) => requestAnimationFrame(() => {
    const el = scrollRef.current
    const row = el?.querySelector(`[data-lane="${id}"]`)
    if (!el || !row) return
    const box = el.getBoundingClientRect(), r = row.getBoundingClientRect()
    const top = box.top + 32 // the sticky time ruler
    const bottom = box.top + el.clientHeight
    if (r.top < top) el.scrollTop -= top - r.top
    else if (r.bottom > bottom) el.scrollTop += r.bottom - bottom
  })

  const addStand = (e: RMouseEvent) => {
    const used = new Set(plan.stands.map((s) => s.name))
    let n = 1
    while (used.has(String(n))) n++
    const stand: Stand = { id: uid(), name: String(n), level: 'C', blocks: [] }
    dispatch({ type: 'edit', fn: (p) => ({ ...p, stands: [...p.stands, stand] }) })
    setEditing({ id: stand.id, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() })
    reveal(stand.id)
  }

  // Locked stands sit at the bottom; unlocking puts them back in their usual place.
  const lockedStands = plan.stands.filter((s) => s.locked)
  const ordered = [...plan.stands.filter((s) => !s.locked), ...lockedStands]

  const editingStand = editing && plan.stands.find((s) => s.id === editing.id)

  return (
    <div className="tl-scroll" ref={scrollRef}>
      <div className="tl-inner" style={{ width: LABEL_W + width }}>
        <div className="tl-ruler-row">
          <div className="tl-corner">Stand</div>
          <div className="tl-ruler" style={{ width }}>
            {ticks.map((t) => (
              <div key={t} className={'tick' + (t % major === 0 ? ' major' : '')} style={{ left: t * pps }}>
                {t % major === 0 ? <span>{fmtClock(t)}</span> : null}
              </div>
            ))}
          </div>
        </div>

        {ordered.map((stand) => {
          const view = views.get(stand.id)
          const noFit = dragFlight && !canUse(dragFlight, stand)
          const match = dragFlight && !noFit && loopsMatch(plan, dragFlight, stand.id)
          const used = view && (view.visits.length > 0 || view.blocked.length > 0)
          const covers = stand.blocks.map(nameOf).filter(Boolean).join(' · ')
          return (
            <Fragment key={stand.id}>
            {stand === lockedStands[0] && (
              <div className="tl-divider"><span>Locked · {lockedStands.length}</span></div>
            )}
            <div className={'tl-row' + (stand.locked ? ' locked' : '')} style={{ height: ROW_H }}>
              <div
                className={'stand-label' + (editing?.id === stand.id ? ' open' : '') + (stand.blocks.length ? ' combined' : '')}
                onClick={(e) => setEditing({ id: stand.id, rect: e.currentTarget.getBoundingClientRect() })}
                title="Click to edit"
              >
                <div className="stand-text">
                  <span className="stand-name">{stand.name}</span>
                  {covers && <span className="stand-covers">covers {covers}</span>}
                  {used && !stand.locked && (
                    <span className="stand-stats" title={`${view.landingsPerHour.toFixed(1)} landings/h · ${Math.round(view.use * 100)}% of the time occupied or blocked · ${fmtDur(view.waitPerHour)} holding per hour`}>
                      {Math.round(view.use * 100)}%{view.waitPerHour >= 1 ? '' : ' used'}
                      {view.waitPerHour >= 1 && <b> · {fmtDur(view.waitPerHour)}/h</b>}
                    </span>
                  )}
                </div>
                {stand.cargo && (
                  <span
                    className={'cargo-tag' + (stand.pax === false ? ' only' : '')}
                    title={stand.pax === false ? 'Cargo only: no passenger planes' : 'Takes cargo and passenger planes'}
                  >CGO</span>
                )}
                <span
                  className={`lvl-badge lvl-${stand.level}` + (takesAllUpTo(stand) ? '' : ' ranged')}
                  title={`Takes planes ${rangeOf(stand)}`}
                >{takesAllUpTo(stand) ? stand.level : rangeOf(stand)}</span>
                <button
                  className={'lock-btn' + (stand.locked ? ' on' : '')}
                  title={stand.locked ? 'Locked: click to unlock' : 'Click to lock (not unlocked in the game yet)'}
                  onClick={(e) => { e.stopPropagation(); updateStand(stand.id, { locked: !stand.locked }) }}
                >
                  <LockIcon open={!stand.locked} />
                </button>
              </div>
              <div
                className={'tl-lane' + (noFit ? ' no-fit' : '') + (match ? ' match' : '')}
                data-lane={stand.id}
                style={{ width, backgroundSize: `${major * pps}px 100%, ${minor * pps}px 100%` }}
              >
                {stand.locked && <span className="lane-locked">Locked</span>}
                {!stand.locked && view && idleGaps(view, length).map(([a, b]) => (
                  <div key={a} className="gap" style={{ left: a * pps, width: (b - a) * pps }} title={`Idle ${fmtDur(b - a)} (${fmtClock(a)}–${fmtClock(b)})`}>
                    {(b - a) * pps >= 34 && <span>{fmtDur(b - a)}</span>}
                  </div>
                ))}
                {view?.blocked.filter((b) => b.start < length).map((b, i) => (
                  <div
                    key={i}
                    className="block-band"
                    style={{ left: b.start * pps, width: (b.end - b.start) * pps }}
                    title={`Blocked: ${b.code} is on ${b.by} ${fmtClock(b.start)}–${fmtClock(b.end)}`}
                  >
                    {(b.end - b.start) * pps > 34 && <span>{b.by}</span>}
                  </div>
                ))}
                {view?.visits.filter((v) => v.arrive < length).map((v) => (
                  <Chip
                    key={v.flight.id + ':' + v.k}
                    v={v}
                    pps={pps}
                    selected={v.flight.id === selectedId}
                    dimmed={v.flight.id === draggingId}
                    onPointerDown={(e) => onChipDown(e, v.flight, v.start - v.flight.placement!.start)}
                  />
                ))}
                {preview && preview.standId === stand.id && <PreviewChips p={preview} pps={pps} />}
              </div>
            </div>
            </Fragment>
          )
        })}

        <div className="tl-row tl-add-row">
          <div className="stand-label">
            <button className="btn ghost small" onClick={addStand}>+ Add stand</button>
          </div>
        </div>
      </div>

      {editingStand && editing && (
        <StandPopover
          key={editingStand.id}
          stand={editingStand}
          stands={plan.stands}
          anchor={editing.rect}
          update={(patch) => {
            updateStand(editingStand.id, patch)
            if (patch.name) reveal(editingStand.id)
          }}
          dispatch={dispatch}
          close={() => setEditing(null)}
        />
      )}
    </div>
  )
}

/**
 * Stretches where the stand is free (not occupied, not blocked) between two
 * landings, within the visible part of the timeline. The open-ended stretch
 * after the last landing in view isn't shown, since its end is off-screen.
 */
function idleGaps(view: StandView, length: number): [number, number][] {
  const busy = [...view.visits, ...view.blocked]
    .map((v) => [v.start, v.end] as [number, number])
    .filter(([a]) => a < length)
    .sort((x, y) => x[0] - y[0])
  if (!busy.length) return []
  const gaps: [number, number][] = []
  let end = 0
  for (const [a, b] of busy) {
    if (a - end >= 1) gaps.push([end, a])
    end = Math.max(end, b)
  }
  return gaps
}

function LockIcon({ open }: { open: boolean }) {
  return (
    <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden>
      <rect x="1" y="6" width="10" height="7.5" rx="1.5" fill="currentColor" />
      <path d={open ? 'M3.2 6V4a2.8 2.8 0 0 1 5.5-.7' : 'M3.2 6V4a2.8 2.8 0 0 1 5.6 0v2'} stroke="currentColor" strokeWidth="1.6" fill="none" />
    </svg>
  )
}

function Chip({ v, pps, selected, dimmed, onPointerDown }: {
  v: Visit; pps: number; selected: boolean; dimmed: boolean
  onPointerDown: (e: RPointerEvent) => void
}) {
  const f = v.flight
  const w = Math.max(f.ground * pps, 6)
  const cls = ['chip', `lvl-${f.level}`]
  if (v.k > 0) cls.push('repeat')
  if (v.wait > 0) cls.push('clash')
  if (v.problem) cls.push('bad-level')
  if (selected) cls.push('selected')
  if (dimmed) cls.push('dimmed')
  const tip = [
    `${f.code} · ${f.airport} · plane ${f.level}${f.cargo ? ' · cargo' : ''}`,
    v.wait > 0
      ? `Came back ${fmtClock(v.arrive)}, held ${fmtDur(v.wait)}, landed ${fmtClock(v.start)}`
      : `Lands ${fmtClock(v.start)}`,
    `Leaves ${fmtClock(v.end)} (${fmtDur(f.ground)} on stand) · away ${fmtDur(f.trip)} · loop ${fmtDur(cycleOf(f))}`,
    v.k > 0 ? `Visit #${v.k + 1}` : 'First visit (drag to move the whole flight)',
    v.problem ? `⚠ ${v.problem}` : '',
  ].filter(Boolean).join(NL)
  return (
    <>
      {v.wait > 0 && (
        <div className="hold-bar" style={{ left: v.arrive * pps, width: v.wait * pps }} title={`${f.code} holding ${fmtDur(v.wait)}`} />
      )}
      <div className={cls.join(' ')} style={{ left: v.start * pps, width: w }} title={tip} onPointerDown={onPointerDown}>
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
        {(v.wait > 0 || v.problem) && w > 30 && <span className="chip-warn">!</span>}
      </div>
    </>
  )
}

function PreviewChips({ p, pps }: { p: DragPreview; pps: number }) {
  const cyc = Math.max(cycleOf(p.flight), 1)
  const effect = [
    `${p.landingsDelta >= 0 ? '+' : ''}${p.landingsDelta.toFixed(1)} landings/h`,
    p.waitDelta >= 1 ? `+${fmtDur(p.waitDelta)} hold/h` : p.waitDelta <= -1 ? `−${fmtDur(-p.waitDelta)} hold/h` : 'no extra holding',
  ].join(' · ')
  return (
    <>
      {[0, 1].map((k) => (
        <div
          key={k}
          className={'chip preview ' + (p.problem ? 'invalid' : `lvl-${p.flight.level}`)}
          style={{ left: (p.start + k * cyc) * pps, width: Math.max(p.flight.ground * pps, 6) }}
        >
          {k === 0 && <span className="chip-code">{p.problem ?? fmtClock(p.start)}</span>}
        </div>
      ))}
      {!p.problem && (
        <div className={'preview-effect' + (p.match ? ' good' : p.waitDelta >= 1 ? ' warn' : '')} style={{ left: p.start * pps }}>
          {p.match && <b>Loops match · </b>}{effect}
        </div>
      )}
    </>
  )
}

/** Small pop-up for the rarely changed stand settings. Changes apply straight away. */
/** A row of A-G bubbles: click to switch a plane size on or off for this stand. */
function SizePick({ stand, update }: { stand: Stand; update: (patch: Partial<Stand>) => void }) {
  const on = sizesOf(stand)
  const toggle = (l: Level) => {
    const next = on.includes(l) ? on.filter((x) => x !== l) : LEVELS.filter((x) => x === l || on.includes(x))
    if (!next.length) return // a stand takes at least one size
    update({ sizes: next, level: next[next.length - 1] })
  }
  return (
    <div className="level-pick" role="group" aria-label="Plane sizes">
      {LEVELS.map((l) => (
        <button
          key={l}
          className={`lvl-${l}` + (on.includes(l) ? ' on' : '')}
          onClick={() => toggle(l as Level)}
          title={on.includes(l) ? `Takes ${l} planes: click to turn off` : `Click to take ${l} planes`}
          aria-pressed={on.includes(l)}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

function StandPopover({ stand, stands, anchor, update, dispatch, close }: {
  stand: Stand; stands: Stand[]; anchor: DOMRect
  update: (patch: Partial<Stand>) => void; dispatch: (a: EditAction) => void; close: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [name, setName] = useState(stand.name)

  useEffect(() => {
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    // Defer so the click that opened the pop-up doesn't close it.
    const t = window.setTimeout(() => window.addEventListener('mousedown', down))
    window.addEventListener('keydown', key)
    return () => { window.clearTimeout(t); window.removeEventListener('mousedown', down); window.removeEventListener('keydown', key) }
  }, [close])

  const commitName = () => {
    const n = name.trim()
    if (n && n !== stand.name) update({ name: n })
  }
  const toggleBlock = (id: string) =>
    update({ blocks: stand.blocks.includes(id) ? stand.blocks.filter((b) => b !== id) : [...stand.blocks, id] })
  const remove = () => {
    dispatch({
      type: 'edit',
      fn: (p) => ({
        ...p,
        stands: p.stands.filter((s) => s.id !== stand.id).map((s) => ({ ...s, blocks: s.blocks.filter((b) => b !== stand.id) })),
        flights: p.flights.map((f) => (f.placement?.standId === stand.id ? { ...f, placement: null } : f)),
      }),
    })
    close()
  }

  const top = Math.min(anchor.top, window.innerHeight - 300)
  return (
    <div className="popover" ref={ref} style={{ left: anchor.right + 6, top }}>
      <div className="pop-row">
        <input
          className="pop-name"
          value={name}
          autoFocus
          maxLength={6}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => { if (e.key === 'Enter') { commitName(); close() } }}
          aria-label="Stand name"
        />
        <SizePick stand={stand} update={update} />
      </div>

      <div className="pop-label">Blocks these stands when used</div>
      <div className="block-pick">
        {stands.filter((s) => s.id !== stand.id).map((s) => (
          <button key={s.id} className={stand.blocks.includes(s.id) ? 'on' : ''} onClick={() => toggleBlock(s.id)}>
            {s.name}
          </button>
        ))}
      </div>

      <div className="pop-checks">
        <label className="pop-check">
          <input
            type="checkbox"
            checked={stand.pax !== false}
            disabled={stand.pax !== false && !stand.cargo}
            onChange={(e) => update({ pax: e.target.checked ? undefined : false })}
          />
          Passenger
        </label>
        <label className="pop-check">
          <input
            type="checkbox"
            checked={!!stand.cargo}
            disabled={!!stand.cargo && stand.pax === false}
            onChange={(e) => update({ cargo: e.target.checked })}
          />
          Cargo
        </label>
      </div>

      <div className="pop-foot">
        <label className="pop-check">
          <input type="checkbox" checked={!!stand.locked} onChange={(e) => { update({ locked: e.target.checked }); close() }} />
          Locked
        </label>
        <button className="link danger" onClick={remove}>Delete stand</button>
      </div>
    </div>
  )
}
