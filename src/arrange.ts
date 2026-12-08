import { SNAP, cycleOf, fits, holdPerHour, type Flight, type Plan } from './model'

/** Hold time in seconds per game hour. */
export interface HoldScore {
  /** With the exact arrival times in the plan. */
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
 * Find stands (and then arrival times) that keep holding as low as possible.
 *
 * In the game you can't pick exact arrival times, so the stand choice is scored
 * against several random sets of arrival times; only once the stands are chosen
 * are arrival times tuned. Local search with restarts: move a flight to another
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

  // ---- Phase 2: tune arrival times on those stands ----
  const starts = flights.map((f, i) =>
    f.placement && f.placement.standId === bestStands[i] ? f.placement.start : phaseStart(f, rand()),
  )
  const build = () => withStands(bestStands, (i) => starts[i])
  let score = holdPerHour(build())
  const placedIdx = movable.filter((i) => bestStands[i])
  for (let step = 0; step < 2000 && placedIdx.length; step++) {
    tick()
    const i = placedIdx[Math.floor(rand() * placedIdx.length)]
    const old = starts[i]
    if (rand() < 0.5) {
      starts[i] = Math.floor((rand() * cycleOf(flights[i])) / SNAP) * SNAP
    } else {
      // Try landing right as another flight on the same stand leaves.
      const j = placedIdx[Math.floor(rand() * placedIdx.length)]
      if (j === i || bestStands[j] !== bestStands[i]) continue
      starts[i] = starts[j] + flights[j].ground
    }
    const s = holdPerHour(build())
    if (s <= score) score = s
    else starts[i] = old
  }

  const result = build()
  onProgress(1)
  return {
    plan: result,
    before,
    after: { exact: score, random: randomHold(bestStands, 12) },
    moved: flights.filter((f, i) => f.placement && bestStands[i] && f.placement.standId !== bestStands[i]).length,
    newlyPlaced: flights.filter((f, i) => !f.placement && bestStands[i]).length,
    unplaceable,
  }
}
