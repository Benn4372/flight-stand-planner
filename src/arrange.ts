import { SNAP, canUse, cycleOf, holdStats, resolveStart, simulate, type Flight, type Plan } from './model'

export interface LayoutScore {
  /** Landings per game hour as the board shows it (same as the header). */
  landings: number
  /** Expected landings per hour whatever the arrival times: what the stand choice alone is worth. */
  landingsAnyTiming: number
  /** Seconds of holding per game hour as the board shows it. */
  hold: number
}

export interface ArrangeResult {
  plan: Plan
  before: LayoutScore
  after: LayoutScore
  /** Flights that ended up on a different stand. */
  moved: number
  /** Flights that had no stand before and now do. */
  newlyPlaced: number
  /** Flights with no unlocked stand they're allowed on. */
  unplaceable: string[]
  /** Flights that were on a stand they can't use (locked, wrong size, no cargo) and now aren't. */
  fixed: number
  /**
   * True only if the new layout beats the current one on landings per hour for
   * any timing (what you actually get, since planes join the rotation whenever
   * they're back), or ties on that and beats it on the board. A layout that
   * breaks no rules always beats one that does. Otherwise plan is the current
   * plan, unchanged.
   */
  improved: boolean
}

/** Smallest gain in landings per hour that counts as better (not just noise). */
const MIN_GAIN = 0.01

/** Small seeded random generator so results are repeatable. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Random arrival-time sets used while searching, and (more of them) for the final score. */
const PHASE_SETS = 8
const SCORE_SETS = 32
const SEARCH_HOURS = 8

/**
 * Find stands, then a landing order, that give the most landings per hour for
 * any timing: planes join the rotation whenever they're back, in whatever
 * order, so a layout that only works with exact start times isn't worth much.
 *
 * Every second a plane spends holding costs it 1/loop of a landing, so the
 * search minimises landings lost rather than seconds held: holding a
 * short-loop flight costs more than holding a long-loop one.
 *
 * 1. Stands: you can't pick exact arrival times in the game, so each choice is
 *    scored against several random sets of arrival times. Local search with
 *    restarts: move a flight to another stand, or swap two, and keep the change
 *    if it doesn't lose more landings.
 * 2. Order: first landings are packed back to back from 0:00 on each stand, so
 *    every plane lands as soon as it can. Waiting for that first slot counts as
 *    lost landings too, and the order on each stand is searched.
 */
export function autoArrange(plan: Plan, onProgress: (fraction: number) => void = () => {}, seed = 1): ArrangeResult {
  const rand = rng(seed)
  const flights = plan.flights
  const n = flights.length
  const open = plan.stands.filter((s) => !s.locked)
  const eligible = flights.map((f) => open.filter((s) => canUse(f, s)).map((s) => s.id))
  const movable = flights.map((_, i) => i).filter((i) => eligible[i].length > 0)
  const unplaceable = flights.filter((_, i) => !eligible[i].length).map((f) => f.code)
  const loop = (f: Flight) => Math.max(cycleOf(f), 1)

  // Fixed sample of arrival times (not tied to the search seed), so the same
  // layout always gets the same "any timing" score from run to run.
  const phaseRand = rng(20261208)
  const scorePhases = Array.from({ length: SCORE_SETS }, () => flights.map(() => phaseRand()))
  const phases = scorePhases.slice(0, PHASE_SETS)
  const phaseStart = (f: Flight, u: number) => Math.floor((u * loop(f)) / SNAP) * SNAP

  const withStands = (stands: (string | null)[], starts: (i: number) => number): Plan => ({
    ...plan,
    flights: flights.map((f, i) => ({ ...f, placement: stands[i] ? { standId: stands[i]!, start: starts(i) } : null })),
  })
  /** Landings per hour lost to holding, averaged over random arrival times. */
  const randomLost = (stands: (string | null)[], hours: number, sets = phases) => {
    let total = 0
    for (const u of sets) total += holdStats(withStands(stands, (i) => phaseStart(flights[i], u[i])), hours).lost
    return total / sets.length
  }
  /** Landings per hour if nobody ever held. */
  const ideal = (stands: (string | null)[]) => flights.reduce((t, f, i) => t + (stands[i] ? 3600 / loop(f) : 0), 0)
  const score = (p: Plan, stands: (string | null)[]): LayoutScore => {
    const sim = simulate(p)
    return { landings: sim.landingsPerHour, landingsAnyTiming: ideal(stands) - randomLost(stands, 12, scorePhases), hold: sim.waitPerHour }
  }
  // Flights on stands they can't use don't count: their landings aren't real.
  const standById = new Map(plan.stands.map((s) => [s.id, s]))
  const broken = (f: Flight) => !!f.placement && !canUse(f, standById.get(f.placement.standId)!)
  const brokenCount = flights.filter(broken).length
  const legal: Plan = { ...plan, flights: flights.map((f) => (broken(f) ? { ...f, placement: null } : f)) }
  const currentStands = legal.flights.map((f) => f.placement?.standId ?? null)
  const before = score(legal, currentStands)

  // ---- Phase 1: choose stands ----
  const RESTARTS = 6, STEPS = Math.max(300, 40 * movable.length)
  const total = RESTARTS * STEPS + 2000
  let done = 0
  const tick = () => { if (++done % 100 === 0) onProgress(done / total) }

  let bestStands: (string | null)[] = []
  let bestLost = Infinity
  for (let r = 0; r < RESTARTS; r++) {
    const stands: (string | null)[] = flights.map((_, i) => {
      if (!eligible[i].length) return null
      if (r === 0 && currentStands[i] && eligible[i].includes(currentStands[i]!)) return currentStands[i]
      return eligible[i][Math.floor(rand() * eligible[i].length)]
    })
    let lost = randomLost(stands, SEARCH_HOURS)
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
      const l = randomLost(next, SEARCH_HOURS)
      if (l <= lost) { lost = l; for (let k = 0; k < n; k++) stands[k] = next[k] }
    }
    if (lost < bestLost) { bestLost = lost; bestStands = stands.slice() }
  }

  // ---- Phase 2: landing order, everyone as soon as possible ----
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
  // Holding plus waiting for the first slot, both as landings lost per hour.
  const lostLandings = (p: Plan) => holdStats(p).lost + placedIdx.reduce((t, i) => t + starts[i] / loop(flights[i]), 0) / 12
  // Start with the short-loop flights first; each second they wait costs the most.
  let order = placedIdx.slice().sort((x, y) => loop(flights[x]) - loop(flights[y]))
  let built = pack(order)
  let lost = lostLandings(built)
  for (let step = 0; step < 2000 && placedIdx.length > 1; step++) {
    tick()
    const x = Math.floor(rand() * order.length), y = Math.floor(rand() * order.length)
    if (x === y || bestStands[order[x]] !== bestStands[order[y]]) continue
    const next = order.slice()
    ;[next[x], next[y]] = [next[y], next[x]]
    const p = pack(next)
    const l = lostLandings(p)
    if (l <= lost) { lost = l; order = next; built = p }
  }

  onProgress(1)
  const after = score(built, bestStands)
  const anyGain = after.landingsAnyTiming - before.landingsAnyTiming
  const improved = brokenCount > 0 ||
    anyGain >= MIN_GAIN ||
    (anyGain > -1e-9 && after.landings - before.landings >= MIN_GAIN)
  if (!improved) return { plan, before, after: before, moved: 0, newlyPlaced: 0, unplaceable, fixed: 0, improved }
  return {
    plan: built,
    before,
    after,
    moved: flights.filter((f, i) => !broken(f) && f.placement && bestStands[i] && f.placement.standId !== bestStands[i]).length,
    newlyPlaced: flights.filter((f, i) => !f.placement && bestStands[i]).length,
    unplaceable,
    fixed: brokenCount,
    improved,
  }
}
