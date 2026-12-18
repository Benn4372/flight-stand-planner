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
  /** Takes cargo planes. */
  cargo?: boolean
  /** Takes passenger planes. Missing means yes; false makes a cargo-only stand. */
  pax?: boolean
  /**
   * Plane sizes it takes, e.g. ['D'] for 2A or ['A','B','C','D'] for 11. Missing
   * means everything up to level. level is kept equal to the biggest one.
   */
  sizes?: Level[]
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
  /** Cargo plane: needs a cargo stand. */
  cargo?: boolean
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
  /** 4 = cargo and own-level-only stands. 3 = several airports. 2 = one plan in seconds. 1 = one plan in minutes. */
  version: 4
  airports: Plan[]
}

export type Edit = (p: Plan) => Plan
export type EditAction = { type: 'edit'; fn: Edit }

/** Placement snaps to this many seconds. */
export const SNAP = 5

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export const levelIndex = (l: Level) => LEVELS.indexOf(l)
export const fits = (flight: Level, stand: Level) => levelIndex(flight) <= levelIndex(stand)

/** Plane sizes a stand takes, smallest first. */
export function sizesOf(s: Stand): Level[] {
  const ok = s.sizes?.filter((l) => LEVELS.includes(l))
  return ok?.length ? LEVELS.filter((l) => ok.includes(l)) : LEVELS.filter((l) => fits(l, s.level))
}
/** True when a stand takes every size from A up to its biggest (the usual case). */
export const takesAllUpTo = (s: Stand) => sizesOf(s).length === levelIndex(s.level) + 1
/** Plane sizes a stand takes, as text: "A–C", "D", "C–G", "B, D". */
export function rangeOf(s: Stand): string {
  const sz = sizesOf(s)
  if (sz.length === 1) return sz[0]
  const contiguous = levelIndex(sz[sz.length - 1]) - levelIndex(sz[0]) === sz.length - 1
  return contiguous ? `${sz[0]}–${sz[sz.length - 1]}` : sz.join(', ')
}

/**
 * Why this plane can't use this stand, as a short label ("Locked", "Too big",
 * "Wrong size", "No cargo", "Cargo only"), or null if it can.
 */
export function whyNot(f: { level: Level; cargo?: boolean }, s: Stand): string | null {
  if (s.locked) return 'Locked'
  if (!fits(f.level, s.level)) return 'Too big'
  if (!sizesOf(s).includes(f.level)) return 'Wrong size'
  if (f.cargo && !s.cargo) return 'No cargo'
  if (!f.cargo && s.pax === false) return 'Cargo only'
  return null
}
export const canUse = (f: { level: Level; cargo?: boolean }, s: Stand) => !whyNot(f, s)

/** The same reason as a sentence. */
export function whyNotText(f: { level: Level; cargo?: boolean }, s: Stand): string | null {
  const r = whyNot(f, s)
  if (!r) return null
  if (r === 'Locked') return `Stand ${s.name} is locked`
  if (r === 'No cargo') return `Stand ${s.name} doesn't take cargo`
  if (r === 'Cargo only') return `Stand ${s.name} is cargo only`
  return `Stand ${s.name} takes planes ${rangeOf(s)}, not ${f.level}`
}
export const cycleOf = (f: Flight) => f.ground + f.trip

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
    if (n % 2 === 0) stands.push({ id: uid(), name: `${n}A`, level: 'D', blocks: [ids[n - 1], ids[n]], sizes: ['D'] })
  }
  stands.push({ id: uid(), name: '11', level: 'D', blocks: [], cargo: true })
  return stands
}

export function newAirport(name: string): Plan {
  return { id: uid(), name, stands: defaultStands(), flights: [] }
}

export function emptyWorkspace(): Workspace {
  return { version: 4, airports: [newAirport('Home')] }
}

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
/** Stands in name order, numbers counted as numbers: 2, 2A, 3, 10, B1. */
export const sortStands = (stands: Stand[]) => [...stands].sort((a, b) => byName.compare(a.name, b.name))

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

/* ---------- simulation ---------- */

/** How far ahead the simulation runs, in game hours. */
export const SIM_HOURS = 12

/** One landing of a flight, as it really plays out (including waiting for the stand). */
export interface Visit {
  flight: Flight
  /** 0 = first visit. */
  k: number
  /** When it came back and wanted to land. */
  arrive: number
  /** When it actually landed (later than arrive if it had to hold). */
  start: number
  /** When it left the stand. */
  end: number
  wait: number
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
  visits: Visit[]
  blocked: BlockBand[]
  /** Share of time the stand is occupied or blocked (0-1). The rest is idle. */
  use: number
  /** Seconds of holding per game hour, for flights on this stand. */
  waitPerHour: number
  /** Landings per game hour on this stand. */
  landingsPerHour: number
}

export interface SimResult {
  views: Map<string, StandView>
  /** Seconds of holding per game hour, per flight id. */
  flightWait: Map<string, number>
  landingsPerHour: number
  waitPerHour: number
  /** Average use of the stands that have anything on them (0-1). */
  use: number
}

function unionLength(intervals: [number, number][], horizon: number): number {
  const xs = intervals
    .map(([a, b]) => [Math.max(0, a), Math.min(horizon, b)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0])
  let total = 0, curA = -1, curB = -1
  for (const [a, b] of xs) {
    if (a > curB) { if (curB > curA) total += curB - curA; curA = a; curB = b }
    else curB = Math.max(curB, b)
  }
  if (curB > curA) total += curB - curA
  return total
}

/**
 * Play the plan forward like the game does: a flight that comes back to a busy
 * (or blocked) stand holds until it's free, and everything after that shifts.
 * First come, first served.
 */
export function simulate(plan: Plan, hours = SIM_HOURS): SimResult {
  const horizon = hours * 3600
  const nb = new Map(plan.stands.map((s) => [s.id, neighbours(plan.stands, s.id).map((n) => n.id)]))
  const busyUntil = new Map(plan.stands.map((s) => [s.id, 0]))
  const standById = new Map(plan.stands.map((s) => [s.id, s]))
  const live = plan.flights
    .filter((f) => f.placement && standById.has(f.placement.standId))
    .map((f) => ({ f, next: f.placement!.start, k: 0, wait: 0 }))

  const visitsByStand = new Map<string, Visit[]>(plan.stands.map((s) => [s.id, []]))
  for (;;) {
    let cur: (typeof live)[number] | null = null
    for (const l of live) if (l.next < horizon && (!cur || l.next < cur.next)) cur = l
    if (!cur) break
    const { f } = cur
    const sid = f.placement!.standId
    const stand = standById.get(sid)!
    let land = Math.max(cur.next, busyUntil.get(sid)!)
    for (const n of nb.get(sid)!) land = Math.max(land, busyUntil.get(n)!)
    const end = land + f.ground
    busyUntil.set(sid, end)
    const problem = whyNotText(f, stand)
    visitsByStand.get(sid)!.push({ flight: f, k: cur.k, arrive: cur.next, start: land, end, wait: land - cur.next, problem })
    cur.wait += land - cur.next
    cur.next = end + f.trip
    cur.k++
  }

  const views = new Map<string, StandView>()
  let totalLandings = 0, totalWait = 0, useSum = 0, useCount = 0
  for (const stand of plan.stands) {
    const visits = visitsByStand.get(stand.id)!
    const blocked: BlockBand[] = []
    for (const n of nb.get(stand.id)!) {
      const nName = standById.get(n)!.name
      for (const v of visitsByStand.get(n)!) blocked.push({ start: v.start, end: v.end, by: nName, code: v.flight.code })
    }
    const busy = unionLength([...visits, ...blocked].map((v) => [v.start, v.end] as [number, number]), horizon)
    const landings = visits.filter((v) => v.start < horizon).length
    const wait = visits.reduce((t, v) => t + v.wait, 0)
    const use = busy / horizon
    views.set(stand.id, { visits, blocked, use, waitPerHour: wait / hours, landingsPerHour: landings / hours })
    totalLandings += landings
    totalWait += wait
    if (!stand.locked && (visits.length || blocked.length)) { useSum += use; useCount++ }
  }
  return {
    views,
    flightWait: new Map(live.map((l) => [l.f.id, l.wait / hours])),
    landingsPerHour: totalLandings / hours,
    waitPerHour: totalWait / hours,
    use: useCount ? useSum / useCount : 0,
  }
}

/**
 * Lean version of simulate() for the optimizer. Returns seconds of holding per
 * game hour, and how many landings per hour that holding costs: a flight that
 * holds w seconds over the run loses w / loop of a landing, so holding hurts
 * short-loop flights most.
 */
export function holdStats(plan: Plan, hours = SIM_HOURS): { hold: number; lost: number } {
  const horizon = hours * 3600
  const nb = new Map(plan.stands.map((s) => [s.id, neighbours(plan.stands, s.id).map((n) => n.id)]))
  const busyUntil = new Map(plan.stands.map((s) => [s.id, 0]))
  const live = plan.flights
    .filter((f) => f.placement && busyUntil.has(f.placement.standId))
    .map((f) => ({ f, sid: f.placement!.standId, nbs: nb.get(f.placement!.standId)!, next: f.placement!.start, wait: 0 }))
  for (;;) {
    let cur: (typeof live)[number] | null = null
    for (const l of live) if (l.next < horizon && (!cur || l.next < cur.next)) cur = l
    if (!cur) break
    let land = Math.max(cur.next, busyUntil.get(cur.sid)!)
    for (const n of cur.nbs) land = Math.max(land, busyUntil.get(n)!)
    busyUntil.set(cur.sid, land + cur.f.ground)
    cur.wait += land - cur.next
    cur.next = land + cur.f.ground + cur.f.trip
  }
  let hold = 0, lost = 0
  for (const l of live) { hold += l.wait; lost += l.wait / Math.max(cycleOf(l.f), 1) }
  return { hold: hold / hours, lost: lost / hours }
}

/** Seconds of holding per game hour across all placed flights. */
export const holdPerHour = (plan: Plan, hours = SIM_HOURS) => holdStats(plan, hours).hold

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/**
 * True when this flight can share the stand forever without anyone waiting:
 * for every flight on it (or on a stand that blocks it), both ground times
 * fit inside the gcd of the two loops. Same loops always qualify if there's room.
 */
export function loopsMatch(plan: Plan, flight: Flight, standId: string): boolean {
  const ids = new Set([standId, ...neighbours(plan.stands, standId).map((s) => s.id)])
  const others = plan.flights.filter((f) => f.id !== flight.id && f.placement && ids.has(f.placement.standId))
  if (!others.length) return false
  const c = Math.round(cycleOf(flight))
  return others.every((o) => gcd(c, Math.round(cycleOf(o))) >= flight.ground + o.ground)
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

function fixPlan(p: OldPlan & { id?: string; name?: string }, minutes: boolean, before4: boolean): Plan {
  const k = minutes ? 60 : 1
  return {
    id: p.id ?? uid(),
    name: p.name ?? 'Home',
    stands: p.stands.map((s) => {
      const { exact, min, ...rest } = s as AnyStand & { exact?: boolean; min?: Level }
      const out: Stand = { ...rest, blocks: Array.isArray(s.blocks) ? s.blocks : [] }
      // Earlier versions had an "only its own level" switch, then a smallest size; both become sizes.
      const lo = exact ? s.level : min && LEVELS.includes(min) ? min : null
      if (lo) out.sizes = LEVELS.filter((l) => levelIndex(l) >= levelIndex(lo) && fits(l, s.level))
      if (out.sizes) {
        out.sizes = LEVELS.filter((l) => out.sizes!.includes(l))
        if (out.sizes.length) out.level = out.sizes[out.sizes.length - 1]
        else delete out.sizes
      }
      // Before cargo and own-level-only stands existed: apply them to the default layout's stands.
      if (before4) {
        if (/^\d+A$/i.test(s.name) && out.blocks.length > 0 && s.level === 'D') out.sizes = ['D']
        if (s.name === '11') out.cargo = true
      }
      return out
    }),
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
  if (w && (w.version === 3 || w.version === 4) && Array.isArray(w.airports) && w.airports.length && w.airports.every(isOldPlan)) {
    return { version: 4, airports: (w.airports as OldPlan[]).map((a) => fixPlan(a, false, w.version === 3)) }
  }
  if (isOldPlan(x)) return { version: 4, airports: [fixPlan(x, x.version !== 2, true)] }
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
    const stand = oldStand && plan.stands.find((s) => s.name === oldStand.name && canUse(f, s))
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
