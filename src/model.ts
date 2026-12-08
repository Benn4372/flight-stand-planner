import { countryForAirport } from './geo'

export const LEVELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const
export type Level = (typeof LEVELS)[number]

export interface Stand {
  id: string
  name: string
  level: Level
}

export interface Placement {
  standId: string
  /** Arrival time in game minutes from the start of the timeline. */
  start: number
}

export interface Flight {
  id: string
  code: string
  airport: string
  /** Manual country override; null means look it up from the airport code. */
  country: string | null
  level: Level
  /** Minutes spent on the stand at your airport. */
  ground: number
  /** Minutes away (the round trip, not counting time at your airport). */
  trip: number
  placement: Placement | null
}

export interface Plan {
  version: 1
  stands: Stand[]
  flights: Flight[]
}

export const SNAP = 5

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export const levelIndex = (l: Level) => LEVELS.indexOf(l)
export const fits = (flight: Level, stand: Level) => levelIndex(flight) <= levelIndex(stand)
export const cycleOf = (f: Flight) => f.ground + f.trip
export const countryOf = (f: Flight) => f.country ?? countryForAirport(f.airport)

export function emptyPlan(): Plan {
  return {
    version: 1,
    stands: [
      { id: uid(), name: '1', level: 'C' },
      { id: uid(), name: '2', level: 'C' },
      { id: uid(), name: '3', level: 'E' },
      { id: uid(), name: '4', level: 'G' },
    ],
    flights: [],
  }
}

/* ---------- time formatting / parsing (game minutes) ---------- */

export function fmtDur(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  if (h && m) return `${h}h ${m}m`
  if (h) return `${h}h`
  return `${m}m`
}

export function fmtClock(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return `${h}:${String(m).padStart(2, '0')}`
}

/** Accepts "1h 30m", "1h30", "1:30", "90m", "90", "1.5h". Returns minutes or null. */
export function parseDur(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, '')
  if (!s) return null
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d+):(\d{1,2})$/))) return +m[1] * 60 + +m[2]
  if ((m = s.match(/^(\d+(?:\.\d+)?)h(?:(\d+)m?)?$/))) return Math.round(+m[1] * 60 + (m[2] ? +m[2] : 0))
  if ((m = s.match(/^(\d+)m?$/))) return +m[1]
  return null
}

/* ---------- timeline geometry ---------- */

export interface Occurrence {
  flight: Flight
  k: number
  start: number
  end: number
  overlapMin: number
  overlapWith: string[]
  badLevel: boolean
}

/**
 * For one stand: every flight's visits until all flights on the stand have
 * come back at least once ("one full round").
 */
export function occurrencesForStand(stand: Stand, flights: Flight[]): Occurrence[] {
  const here = flights.filter((f) => f.placement?.standId === stand.id)
  if (!here.length) return []
  const roundEnd = Math.max(...here.map((f) => f.placement!.start + cycleOf(f) + f.ground))
  const occ: Occurrence[] = []
  for (const f of here) {
    const cyc = Math.max(cycleOf(f), 1)
    for (let k = 0; ; k++) {
      const start = f.placement!.start + k * cyc
      if (k > 0 && start >= roundEnd) break
      occ.push({ flight: f, k, start, end: start + f.ground, overlapMin: 0, overlapWith: [], badLevel: !fits(f.level, stand.level) })
      if (k > 50) break
    }
  }
  for (let i = 0; i < occ.length; i++) {
    for (let j = i + 1; j < occ.length; j++) {
      const a = occ[i], b = occ[j]
      if (a.flight.id === b.flight.id) continue
      const ov = Math.min(a.end, b.end) - Math.max(a.start, b.start)
      if (ov > 0) {
        a.overlapMin += ov
        b.overlapMin += ov
        a.overlapWith.push(b.flight.code)
        b.overlapWith.push(a.flight.code)
      }
    }
  }
  return occ
}

export function timelineLength(flights: Flight[]): number {
  let end = 180
  for (const f of flights) if (f.placement) end = Math.max(end, f.placement.start + cycleOf(f) + f.ground)
  return Math.ceil((end + 30) / 60) * 60
}

/* ---------- validation for imported files ---------- */

export function isPlan(x: unknown): x is Plan {
  const p = x as Plan
  return (
    !!p && typeof p === 'object' && Array.isArray(p.stands) && Array.isArray(p.flights) &&
    p.stands.every((s) => typeof s.id === 'string' && typeof s.name === 'string' && LEVELS.includes(s.level)) &&
    p.flights.every(
      (f) => typeof f.id === 'string' && typeof f.code === 'string' && typeof f.airport === 'string' &&
        LEVELS.includes(f.level) && typeof f.ground === 'number' && typeof f.trip === 'number',
    )
  )
}

/**
 * Chips can't overlap, only touch. Given where the user wants a flight's first
 * visit to start on a stand, return the nearest start where that visit fits
 * between the other flights' visits (their return visits included).
 */
export function resolveStart(flights: Flight[], flight: Flight, standId: string, desired: number): number {
  const g = flight.ground
  const horizon = desired + g + 24 * 60
  const busy: [number, number][] = []
  for (const f of flights) {
    if (f.id === flight.id || f.placement?.standId !== standId) continue
    const cyc = Math.max(cycleOf(f), 1)
    for (let s = f.placement.start; s < horizon; s += cyc) busy.push([s, s + f.ground])
  }
  const free = (s: number) => s >= 0 && busy.every(([a, b]) => Math.min(b, s + g) - Math.max(a, s) <= 0)
  if (free(desired)) return desired
  let best: number | null = null
  for (const [a, b] of busy) {
    for (const c of [b, a - g]) {
      if (free(c) && (best === null || Math.abs(c - desired) < Math.abs(best - desired))) best = c
    }
  }
  return best ?? desired
}
