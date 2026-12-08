import { SNAP, cycleOf, fits, holdPerHour, resolveStart, type Flight, type Plan } from './model'

/** Hold time in seconds per game hour. */
export interface HoldScore {
  /** With the exact arrival times on the board (the same number as the header's hold/h). */
  exact: number
  /** Averaged over random arrival times: what the stand choice alone is worth. */
  random: number
}

export interface ArrangeResult {
  plan: Plan
  before: HoldScore
  after: HoldScore
  /** Flights that ended up on a different stand. */
  moved: number
  /** Flights that had no stand before and now do. */
  newlyPlaced: number
  /** Flights with no unlocked stand big enough. */
  unplaceable: string[]
}

/** Small seeded random generator so results are repeatable. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PHASE_SETS = 6
const SEARCH_HOURS = 8

/**
 * Find stands (and then a landing order) that keep holding as low as possible.
 *
 * In the game you can't pick exact arrival times, so the stand choice is scored
 * against several random sets of arrival times. Then first landings are packed
 * back to back from 0:00 on each stand, so no plane waits at an empty stand. Local search with restarts: move a flight to another
 * stand, or swap two flights, and keep the change if holding doesn't get worse.
 */
export function autoArrange(plan: Plan, onProgress: (fraction: number) => void = () => {}, seed = 1): ArrangeResult {
  const rand = rng(seed)
  const flights = plan.flights
  const n = flights.length
  const open = plan.stands.filter((s) => !s.locked)
  const eligible = flights.map((f) => open.filter((s) => fits(f.level, s.level)).map((s) => s.id))
  const movable = flights.map((_, i) => i).filter((i) => eligible[i].length > 0)
  const unplaceable = flights.filter((_, i) => !eligible[i].length).map((f) => f.code)

  const phases = Array.from({ length: PHASE_SETS }, () => flights.map(() => rand()))
  const phaseStart = (f: Flight, u: number) => Math.floor((u * cycleOf(f)) / SNAP) * SNAP

  const withStands = (stands: (string | null)[], starts: (j: number) => number): Plan => ({
    ...plan,
    flights: flights.map((f, i) => ({ ...f, placement: stands[i] ? { standId: stands[i]!, start: starts(i) } : null })),
  })
  const randomHold = (stands: (string | null)[], hours: number) => {
    let total = 0
    for (const u of phases) total += holdPerHour(withStands(stands, (i) => phaseStart(flights[i], u[i])), hours)
    return total / phases.length
  }
  const before: HoldScore = {
    exact: holdPerHour(plan),
    random: randomHold(flights.map((f) => f.placement?.standId ?? null), 12),
  }

  // ---- Phase 1: choose stands ----
  const RESTARTS = 6, STEPS = Math.max(300, 40 * movable.length)
  const total = RESTARTS * STEPS + 2000
  let done = 0
  const tick = () => { if (++done % 100 === 0) onProgress(done / total) }

  let bestStands: (string | null)[] = []
  let bestScore = Infinity
  for (let r = 0; r < RESTARTS; r++) {
    const stands: (string | null)[] = flights.map((f, i) => {
      if (!eligible[i].length) return null
      if (r === 0 && f.placement && eligible[i].includes(f.placement.standId)) return f.placement.standId
      return eligible[i][Math.floor(rand() * eligible[i].length)]
    })
    let score = randomHold(stands, SEARCH_HOURS)
    for (let step = 0; step < STEPS && movable.length; step++) {
      tick()
      const next = stands.slice()
      const i = movable[Math.floor(rand() * movable.length)]
      if (rand() < 0.6 || movable.length < 2) {
        next[i] = eligible[i][Math.floor(rand() * eligible[i].length)]
      } else {
        const j = movable[Math.floor(rand() * movable.length)]
        if (i === j || !eligible[i].includes(stands[j]!) || !eligible[j].includes(stands[i]!)) continue
        next[i] = stands[j]
        next[j] = stands[i]
      }
      const s = randomHold(next, SEARCH_HOURS)
      if (s <= score) { score = s; for (let k = 0; k < n; k++) stands[k] = next[k] }
    }
    if (score < bestScore) { bestScore = score; bestStands = stands.slice() }
  }

  // ---- Phase 2: landing order ----
  // No plane waits at an empty stand: on each stand the first flight lands at
  // 0:00 and each next one the moment the stand (and anything blocking it) is
  // free. Only the order is searched, and any wait for that first slot counts
  // as lost time, the same as holding.
  const placedIdx = movable.filter((i) => bestStands[i])
  const starts = flights.map(() => 0)
  const pack = (order: number[]): Plan => {
    let p: Plan = { ...plan, flights: flights.map((f) => ({ ...f, placement: null })) }
    for (const i of order) {
      const f = p.flights[i]
      starts[i] = resolveStart(p, f, bestStands[i]!, 0)
      const fl = p.flights.slice()
      fl[i] = { ...f, placement: { standId: bestStands[i]!, start: starts[i] } }
      p = { ...p, flights: fl }
    }
    return p
  }
  const lost = (p: Plan) => holdPerHour(p) + placedIdx.reduce((t, i) => t + starts[i], 0) / 12
  // Start with the busiest flights first; they lose the most by waiting.
  let order = placedIdx.slice().sort((x, y) => flights[y].ground / cycleOf(flights[y]) - flights[x].ground / cycleOf(flights[x]))
  let built = pack(order)
  let score = lost(built)
  for (let step = 0; step < 2000 && placedIdx.length > 1; step++) {
    tick()
    const x = Math.floor(rand() * order.length), y = Math.floor(rand() * order.length)
    if (x === y || bestStands[order[x]] !== bestStands[order[y]]) continue
    const next = order.slice()
    ;[next[x], next[y]] = [next[y], next[x]]
    const p = pack(next)
    const sc = lost(p)
    if (sc <= score) { score = sc; order = next; built = p }
  }
  pack(order)

  const result = built
  onProgress(1)
  return {
    plan: result,
    before,
    after: { exact: holdPerHour(result), random: randomHold(bestStands, 12) },
    moved: flights.filter((f, i) => f.placement && bestStands[i] && f.placement.standId !== bestStands[i]).length,
    newlyPlaced: flights.filter((f, i) => !f.placement && bestStands[i]).length,
    unplaceable,
  }
}
