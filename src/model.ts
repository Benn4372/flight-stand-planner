import { countryForAirport } from './geo'

export const LEVELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const
export type Level = (typeof LEVELS)[number]

export interface Stand {
  id: string
  name: string
  level: Level
  /** Stands this one physically overlaps. Blocking works both ways. */
  blocks: string[]
  /** Not unlocked in the game yet: nothing can park here. */
  locked?: boolean
}

export interface Placement {
  standId: string
  /** Arrival time in game seconds from the start of the timeline. */
  start: number
}

export interface Flight {
  id: string
  code: string
  airport: string
  /** Manual country override; null means look it up from the airport code. */
  country: string | null
  level: Level
  /** Seconds spent on the stand at your airport. */
  ground: number
  /** Seconds away (the round trip, not counting time at your airport). */
  trip: number
  placement: Placement | null
}

/** One of your airports: its own stand layout and flights. */
export interface Plan {
  id: string
  name: string
  stands: Stand[]
  flights: Flight[]
}

export interface Workspace {
  /** 3 = several airports. 2 = one plan in seconds. 1 = one plan in minutes. */
  version: 3
  airports: Plan[]
}

export type Edit = (p: Plan) => Plan
export type EditAction = { type: 'edit'; fn: Edit }

/** Placement snaps to this many seconds. */
export const SNAP = 5

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export const levelIndex = (l: Level) => LEVELS.indexOf(l)
export const fits = (flight: Level, stand: Level) => levelIndex(flight) <= levelIndex(stand)
export const cycleOf = (f: Flight) => f.ground + f.trip
export const countryOf = (f: Flight) => f.country ?? countryForAirport(f.airport)

/**
 * Default layout: stands 1-10 (up to C), combined stands 2A..10A (up to D)
 * that each block the two stands under them, and stand 11 (up to D).
 */
export function defaultStands(): Stand[] {
  const stands: Stand[] = []
  const ids: Record<number, string> = {}
  for (let n = 1; n <= 10; n++) {
    ids[n] = uid()
    stands.push({ id: ids[n], name: String(n), level: 'C', blocks: [] })
    if (n % 2 === 0) stands.push({ id: uid(), name: `${n}A`, level: 'D', blocks: [ids[n - 1], ids[n]] })
  }
  stands.push({ id: uid(), name: '11', level: 'D', blocks: [] })
  return stands
}

export function newAirport(name: string): Plan {
  return { id: uid(), name, stands: defaultStands(), flights: [] }
}

export function emptyWorkspace(): Workspace {
  return { version: 3, airports: [newAirport('Home')] }
}

/** Stands that can't be used at the same time as this one (both directions). */
export function neighbours(stands: Stand[], standId: string): Stand[] {
  const me = stands.find((s) => s.id === standId)
  return stands.filter((s) => s.id !== standId && (me?.blocks.includes(s.id) || s.blocks.includes(standId)))
}

/* ---------- time formatting / parsing (game time, in seconds) ---------- */

/** Game time is shown as minutes:seconds. Hours are rare, so 75 minutes is "75:00". */
export function fmtDur(sec: number): string {
  const t = Math.max(0, Math.round(sec))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}
export const fmtClock = fmtDur

/**
 * Accepts "2:30" (2 min 30 s), "2m 30s", "2m", "45s", "1h 5m", or a bare number
 * of minutes ("90", "2.5"). Returns seconds, or null if it can't be read.
 */
export function parseDur(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, '')
  if (!s) return null
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d+):(\d{1,2})$/))) return +m[1] * 60 + +m[2]
  if ((m = s.match(/^(\d+(?:\.\d+)?)$/))) return Math.round(+m[1] * 60)
  if ((m = s.match(/^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+)s?)?$/)) && (m[1] || m[2] || m[3])) {
    return Math.round((m[1] ? +m[1] * 3600 : 0) + (m[2] ? +m[2] * 60 : 0) + (m[3] ? +m[3] : 0))
  }
  return null
}

/* ---------- timeline geometry ---------- */

export interface Occurrence {
  flight: Flight
  k: number
  start: number
  end: number
  overlapSec: number
  overlapWith: string[]
  /** This visit's share of the lost time (each clash is split between both sides). */
  lost: number
  /** Why this flight can't be here, if it can't. */
  problem: string | null
}

/** Time on a stand taken up by a plane on an overlapping stand. */
export interface BlockBand {
  start: number
  end: number
  by: string
  code: string
}

export interface StandView {
  occ: Occurrence[]
  blocked: BlockBand[]
}

/**
 * For each stand: every flight's visits until all flights on the stand have
 * come back at least once ("one full round"), the time blocked by planes on
 * overlapping stands, and any clashes between them.
 */
export function computeStands(plan: Plan): Map<string, StandView> {
  const views = new Map<string, StandView>()
  for (const stand of plan.stands) {
    const here = plan.flights.filter((f) => f.placement?.standId === stand.id)
    const occ: Occurrence[] = []
    if (here.length) {
      const roundEnd = Math.max(...here.map((f) => f.placement!.start + cycleOf(f) + f.ground))
      for (const f of here) {
        const cyc = Math.max(cycleOf(f), 1)
        const problem = stand.locked
          ? `Stand ${stand.name} is locked`
          : !fits(f.level, stand.level) ? `Plane ${f.level} is too big for stand ${stand.name}` : null
        for (let k = 0; k <= 500; k++) {
          const start = f.placement!.start + k * cyc
          if (k > 0 && start >= roundEnd) break
          occ.push({ flight: f, k, start, end: start + f.ground, overlapSec: 0, overlapWith: [], lost: 0, problem })
        }
      }
    }
    views.set(stand.id, { occ, blocked: [] })
  }

  for (const stand of plan.stands) {
    const view = views.get(stand.id)!
    for (const n of neighbours(plan.stands, stand.id)) {
      for (const o of views.get(n.id)?.occ ?? []) {
        view.blocked.push({ start: o.start, end: o.end, by: n.name, code: o.flight.code })
      }
    }
  }

  for (const view of views.values()) {
    const { occ, blocked } = view
    for (let i = 0; i < occ.length; i++) {
      const a = occ[i]
      for (let j = i + 1; j < occ.length; j++) {
        const b = occ[j]
        if (a.flight.id === b.flight.id) continue
        const ov = Math.min(a.end, b.end) - Math.max(a.start, b.start)
        if (ov > 0) {
          a.overlapSec += ov
          b.overlapSec += ov
          a.lost += ov / 2
          b.lost += ov / 2
          a.overlapWith.push(b.flight.code)
          b.overlapWith.push(a.flight.code)
        }
      }
      for (const b of blocked) {
        const ov = Math.min(a.end, b.end) - Math.max(a.start, b.start)
        if (ov > 0) {
          a.overlapSec += ov
          a.lost += ov / 2
          a.overlapWith.push(`${b.code} on ${b.by}`)
        }
      }
    }
  }
  return views
}

export function timelineLength(flights: Flight[]): number {
  let end = 300
  for (const f of flights) if (f.placement) end = Math.max(end, f.placement.start + cycleOf(f) + f.ground)
  return Math.ceil((end * 1.05 + 15) / 60) * 60
}

/**
 * Chips can't overlap, only touch. Given where the user wants a flight's first
 * visit to start on a stand, return the nearest start where that visit fits
 * between the other visits on that stand and on any stand that blocks it.
 */
export function resolveStart(plan: Plan, flight: Flight, standId: string, desired: number): number {
  const g = flight.ground
  const standIds = new Set([standId, ...neighbours(plan.stands, standId).map((s) => s.id)])
  const others = plan.flights.filter((f) => f.id !== flight.id && f.placement && standIds.has(f.placement.standId))
  const window = 2 * Math.max(g, ...others.map(cycleOf))
  const lo = desired - window, hi = desired + g + window
  const busy: [number, number][] = []
  for (const f of others) {
    const cyc = Math.max(cycleOf(f), 1)
    let s = f.placement!.start
    if (s < lo) s += Math.floor((lo - s) / cyc) * cyc
    for (; s < hi; s += cyc) busy.push([s, s + f.ground])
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

/* ---------- loading old and imported data ---------- */

type AnyStand = Omit<Stand, 'blocks'> & { blocks?: string[] }
type OldPlan = { version?: number; stands: AnyStand[]; flights: Flight[] }

function isOldPlan(x: unknown): x is OldPlan {
  const p = x as OldPlan
  return (
    !!p && typeof p === 'object' && Array.isArray(p.stands) && Array.isArray(p.flights) &&
    p.stands.every((s) => typeof s.id === 'string' && typeof s.name === 'string' && LEVELS.includes(s.level)) &&
    p.flights.every(
      (f) => typeof f.id === 'string' && typeof f.code === 'string' && typeof f.airport === 'string' &&
        LEVELS.includes(f.level) && typeof f.ground === 'number' && typeof f.trip === 'number',
    )
  )
}

function fixPlan(p: OldPlan & { id?: string; name?: string }, minutes: boolean): Plan {
  const k = minutes ? 60 : 1
  return {
    id: p.id ?? uid(),
    name: p.name ?? 'Home',
    stands: p.stands.map((s) => ({ ...s, blocks: Array.isArray(s.blocks) ? s.blocks : [] })),
    flights: p.flights.map((f) => ({
      ...f,
      ground: f.ground * k,
      trip: f.trip * k,
      placement: f.placement ? { ...f.placement, start: f.placement.start * k } : null,
    })),
  }
}

/** Turn anything this app has ever saved into a current Workspace, or null. */
export function toWorkspace(x: unknown): Workspace | null {
  const w = x as { version?: number; airports?: unknown[] }
  if (w && w.version === 3 && Array.isArray(w.airports) && w.airports.length && w.airports.every(isOldPlan)) {
    return { version: 3, airports: (w.airports as OldPlan[]).map((a) => fixPlan(a, false)) }
  }
  if (isOldPlan(x)) return { version: 3, airports: [fixPlan(x, x.version !== 2)] }
  return null
}

/**
 * Copy every flight from one airport into another. Flights whose code is already
 * there are skipped. A flight keeps its stand and arrival time when the target has
 * an unlocked stand with the same name that's big enough (nudged to the nearest
 * free gap if needed); otherwise it arrives unplaced.
 */
export function copyFlights(from: Plan, to: Plan): { plan: Plan; added: number; placed: number; skipped: number } {
  const codes = new Set(to.flights.map((f) => f.code))
  let plan = to
  let added = 0, placed = 0, skipped = 0
  for (const f of from.flights) {
    if (codes.has(f.code)) { skipped++; continue }
    codes.add(f.code)
    const oldStand = f.placement && from.stands.find((s) => s.id === f.placement!.standId)
    const stand = oldStand && plan.stands.find((s) => s.name === oldStand.name && !s.locked && fits(f.level, s.level))
    const copy: Flight = { ...f, id: uid(), placement: null }
    if (stand && f.placement) {
      copy.placement = { standId: stand.id, start: resolveStart(plan, copy, stand.id, f.placement.start) }
      placed++
    }
    plan = { ...plan, flights: [...plan.flights, copy] }
    added++
  }
  return { plan, added, placed, skipped }
}
