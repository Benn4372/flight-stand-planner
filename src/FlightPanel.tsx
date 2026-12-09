import { useState, type PointerEvent as RPointerEvent } from 'react'
import { AutoArrange } from './AutoArrange'
import { Flag } from './Flag'
import { COUNTRIES, countryForAirport, countryOf } from './geo'
import {
  LEVELS, canUse, fmtClock, whyNot, fmtDur, parseDur, resolveStart, uid,
  type EditAction, type Flight, type Level, type Plan,
} from './model'

interface Props {
  plan: Plan
  selectedId: string | null
  creating: boolean
  setSelected: (id: string | null) => void
  setCreating: (on: boolean) => void
  dispatch: (a: EditAction) => void
  onItemDown: (e: RPointerEvent, flight: Flight) => void
  unplaceHover: boolean
  otherAirports: { id: string; name: string; count: number }[]
  copyFrom: (airportId: string) => void
  /** Hold time per game hour, per flight id. */
  flightWait: Map<string, number>
}

const sortedCountries = Object.entries(COUNTRIES).sort((a, b) => a[1].localeCompare(b[1]))

export function FlightPanel({ plan, selectedId, creating, setSelected, setCreating, dispatch, onItemDown, unplaceHover, otherAirports, copyFrom, flightWait }: Props) {
  const selected = plan.flights.find((f) => f.id === selectedId) ?? null
  const unplaced = plan.flights.filter((f) => !f.placement)
  const placed = plan.flights.filter((f) => f.placement)
  const standName = (id: string) => plan.stands.find((s) => s.id === id)?.name ?? '?'

  const item = (f: Flight) => (
    <li
      key={f.id}
      className={'flight-item' + (f.id === selectedId ? ' selected' : '')}
      onPointerDown={(e) => onItemDown(e, f)}
      title="Drag onto a stand, or click to edit"
    >
      <span className={`lvl-bar lvl-${f.level}`} />
      <Flag country={countryOf(f)} size={18} />
      <div className="fi-main">
        <div className="fi-top">
          <strong>{f.code}</strong>
          <span className="fi-apt">{f.airport}</span>
          <span className={`lvl-badge lvl-${f.level}`}>{f.level}</span>
          {f.cargo && <span className="cargo-tag">CGO</span>}
        </div>
        <div className="fi-sub">
          {fmtDur(f.ground)} here · {fmtDur(f.trip)} away
          {f.placement && <> · <b>Stand {standName(f.placement.standId)}</b> @ {fmtClock(f.placement.start)}</>}
          {(flightWait.get(f.id) ?? 0) >= 1 && <span className="fi-wait"> · holds {fmtDur(flightWait.get(f.id)!)}/h</span>}
        </div>
      </div>
    </li>
  )

  return (
    <aside className="panel">
      {(creating || selected) ? (
        <FlightEditor
          key={selected && !creating ? JSON.stringify(selected) : 'new'}
          plan={plan}
          flight={creating ? null : selected}
          dispatch={dispatch}
          close={() => { setCreating(false); setSelected(null) }}
          onCreated={(id) => { setCreating(false); setSelected(id) }}
        />
      ) : (
        <button className="btn primary block" onClick={() => { setSelected(null); setCreating(true) }}>+ New flight</button>
      )}
      {otherAirports.some((a) => a.count > 0) && (
        <select
          className="copy-from"
          value=""
          onChange={(e) => { if (e.target.value) copyFrom(e.target.value) }}
          title="Copy every flight from another airport into this one"
        >
          <option value="">Copy flights from another airport…</option>
          {otherAirports.filter((a) => a.count > 0).map((a) => (
            <option key={a.id} value={a.id}>{a.name} ({a.count} flights)</option>
          ))}
        </select>
      )}

      {plan.flights.length >= 2 && <AutoArrange key={plan.id} plan={plan} dispatch={dispatch} />}

      <div className={'flight-lists' + (unplaceHover ? ' unplace-hover' : '')} data-unplace="1">
        <h3>Not placed <span className="count">{unplaced.length}</span></h3>
        {unplaced.length ? <ul>{unplaced.map(item)}</ul> : (
          <p className="empty">{plan.flights.length ? 'Every flight has a stand.' : 'No flights yet. Add one above, then drag it onto a stand.'}</p>
        )}
        {placed.length > 0 && (
          <>
            <h3>On stands <span className="count">{placed.length}</span></h3>
            <ul>{placed.map(item)}</ul>
          </>
        )}
        <p className="hint">Drop a chip here to take it off its stand.</p>
      </div>
    </aside>
  )
}

function FlightEditor({ plan, flight, dispatch, close, onCreated }: {
  plan: Plan; flight: Flight | null; dispatch: (a: EditAction) => void
  close: () => void; onCreated: (id: string) => void
}) {
  const [code, setCode] = useState(flight?.code ?? '')
  const [airport, setAirport] = useState(flight?.airport ?? '')
  const [country, setCountry] = useState<string>(flight?.country ?? '')
  const [level, setLevel] = useState<Level>(flight?.level ?? 'C')
  const [cargo, setCargo] = useState(!!flight?.cargo)
  const [ground, setGround] = useState(flight ? fmtDur(flight.ground) : '')
  const [trip, setTrip] = useState(flight ? fmtDur(flight.trip) : '')
  const [standId, setStandId] = useState(flight?.placement?.standId ?? '')
  const [arrive, setArrive] = useState(flight?.placement ? fmtClock(flight.placement.start) : '0:00')
  const [touched, setTouched] = useState(false)

  const autoCountry = countryForAirport(airport)
  const effCountry = country || autoCountry
  const groundSec = parseDur(ground)
  const tripSec = parseDur(trip)
  const arriveSec = parseDur(arrive)
  const errors: string[] = []
  if (!code.trim()) errors.push('Give the flight a code.')
  if (!/^[A-Z]{3}$/.test(airport)) errors.push('Airport must be 3 letters.')
  if (!groundSec) errors.push('Time at your airport: try "0:45" (min:sec) or "2m 30s".')
  if (tripSec === null) errors.push('Round trip time: try "3:30" (min:sec) or "75:00".')
  if (standId && arriveSec === null) errors.push('Arrival time: try "1:30" (min:sec).')
  const chosen = plan.stands.find((s) => s.id === standId)
  const standProblem = chosen ? whyNot({ level, cargo }, chosen) : null
  if (standProblem) errors.push(`Stand ${chosen!.name} won't take this plane (${standProblem}).`)

  const submit = () => {
    setTouched(true)
    if (errors.length) return
    const data = {
      code: code.trim(),
      airport,
      country: country || null,
      level,
      cargo,
      ground: groundSec!,
      trip: tripSec!,
      placement: standId
        ? { standId, start: resolveStart(plan, { ...(flight ?? { id: '' }), ground: groundSec! } as Flight, standId, arriveSec!) }
        : null,
    }
    if (flight) {
      dispatch({ type: 'edit', fn: (p) => ({ ...p, flights: p.flights.map((f) => (f.id === flight.id ? { ...f, ...data } : f)) }) })
      close()
    } else {
      const id = uid()
      dispatch({ type: 'edit', fn: (p) => ({ ...p, flights: [...p.flights, { id, ...data }] }) })
      onCreated(id)
    }
  }

  const remove = () => {
    if (!flight) return
    dispatch({ type: 'edit', fn: (p) => ({ ...p, flights: p.flights.filter((f) => f.id !== flight.id) }) })
    close()
  }
  const duplicate = () => {
    if (!flight) return
    const id = uid()
    dispatch({ type: 'edit', fn: (p) => ({ ...p, flights: [...p.flights, { ...flight, id, placement: null }] }) })
    onCreated(id)
  }

  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); submit() }}>
      <div className="editor-head">
        <h2>{flight ? `Edit ${flight.code}` : 'New flight'}</h2>
        <button type="button" className="icon-btn" onClick={close} title="Close">✕</button>
      </div>

      <div className="field-row">
        <label className="field">
          <span>Code</span>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="BA217" maxLength={10} autoFocus={!flight} />
        </label>
        <label className="field narrow">
          <span>Airport</span>
          <input
            value={airport}
            onChange={(e) => setAirport(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3))}
            placeholder="CDG"
          />
        </label>
        <label className="field narrow">
          <span>Plane</span>
          <select value={level} onChange={(e) => setLevel(e.target.value as Level)}>
            {LEVELS.map((l) => <option key={l}>{l}</option>)}
          </select>
        </label>
      </div>

      <label className="pop-check cargo-check">
        <input type="checkbox" checked={cargo} onChange={(e) => setCargo(e.target.checked)} />
        Cargo plane <span className="muted">(only cargo stands)</span>
      </label>

      <label className="field">
        <span>Country</span>
        <div className="with-flag">
          <Flag country={effCountry} size={18} />
          <select value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">
              {autoCountry ? `Auto: ${COUNTRIES[autoCountry]}` : airport.length === 3 ? 'Auto: not recognised, pick one' : 'Auto from airport code'}
            </option>
            {sortedCountries.map(([cc, name]) => <option key={cc} value={cc}>{name}</option>)}
          </select>
        </div>
      </label>

      <div className="field-row">
        <label className="field">
          <span>At your airport (m:ss)</span>
          <input value={ground} onChange={(e) => setGround(e.target.value)} placeholder="0:45" />
        </label>
        <label className="field">
          <span>Round trip (m:ss)</span>
          <input value={trip} onChange={(e) => setTrip(e.target.value)} placeholder="3:30" />
        </label>
      </div>
      {groundSec && tripSec !== null ? (
        <p className="cycle-note">Back on stand every <b>{fmtDur(groundSec + tripSec)}</b></p>
      ) : null}

      <div className="field-row">
        <label className="field">
          <span>Stand</span>
          <select value={standId} onChange={(e) => setStandId(e.target.value)}>
            <option value="">Not placed</option>
            {plan.stands.map((s) => (
              <option key={s.id} value={s.id} disabled={!canUse({ level, cargo }, s)}>
                {s.name} ({s.level}){whyNot({ level, cargo }, s) ? ` · ${whyNot({ level, cargo }, s)}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Arrives at</span>
          <input value={arrive} onChange={(e) => setArrive(e.target.value)} disabled={!standId} placeholder="0:00" />
        </label>
      </div>

      {touched && errors.length > 0 && (
        <ul className="errors">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
      )}

      <div className="editor-actions">
        <button type="submit" className="btn primary">{flight ? 'Apply' : 'Add flight'}</button>
        {flight && <button type="button" className="btn ghost" onClick={duplicate}>Duplicate</button>}
        {flight && <button type="button" className="btn ghost danger" onClick={remove}>Delete</button>}
      </div>
    </form>
  )
}
