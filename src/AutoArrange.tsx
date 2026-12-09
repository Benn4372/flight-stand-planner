import { useEffect, useRef, useState } from 'react'
import type { ArrangeResult } from './arrange'
import { fmtDur, type EditAction, type Plan } from './model'

type State =
  | { kind: 'idle' }
  | { kind: 'running'; fraction: number }
  | { kind: 'done'; result: ArrangeResult }

/** Button + result card for the automatic stand search. Nothing changes until you press Apply. */
export function AutoArrange({ plan, dispatch }: { plan: Plan; dispatch: (a: EditAction) => void }) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const worker = useRef<Worker | null>(null)
  const runs = useRef(0)

  useEffect(() => () => worker.current?.terminate(), [])

  const start = () => {
    worker.current?.terminate()
    const w = new Worker(new URL('./arrange.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    setState({ kind: 'running', fraction: 0 })
    w.onmessage = (e) => {
      if (e.data.type === 'progress') setState({ kind: 'running', fraction: e.data.fraction })
      else { setState({ kind: 'done', result: e.data.result }); w.terminate(); worker.current = null }
    }
    // A different seed each run, so "Try again" can find a different answer.
    w.postMessage({ plan, seed: 1 + runs.current++ })
  }
  const cancel = () => { worker.current?.terminate(); worker.current = null; setState({ kind: 'idle' }) }

  const apply = (result: ArrangeResult) => {
    const byId = new Map(result.plan.flights.map((f) => [f.id, f.placement]))
    dispatch({
      type: 'edit',
      fn: (p) => ({ ...p, flights: p.flights.map((f) => (byId.has(f.id) ? { ...f, placement: byId.get(f.id) ?? null } : f)) }),
    })
    setState({ kind: 'idle' })
  }

  if (state.kind === 'idle') {
    return (
      <button className="btn ghost block auto-btn" onClick={start} title="Search for the stands and landing order with the most landings per hour">
        Auto-arrange stands
      </button>
    )
  }
  if (state.kind === 'running') {
    return (
      <div className="auto-card">
        <div className="auto-head">Searching for a better layout…</div>
        <div className="auto-bar"><i style={{ width: `${Math.round(state.fraction * 100)}%` }} /></div>
        <button className="link" onClick={cancel}>Cancel</button>
      </div>
    )
  }

  const { result: r } = state
  if (!r.improved) {
    return (
      <div className="auto-card">
        <div className="auto-head">No better layout found</div>
        <p className="auto-note">
          Nothing beat your current layout ({r.before.landings.toFixed(2)} landings/h on the board,{' '}
          {r.before.landingsAnyTiming.toFixed(2)} for any timing), so there's nothing to apply.
          {r.unplaceable.length > 0 && <> No stand fits {r.unplaceable.join(', ')}.</>}
        </p>
        <div className="editor-actions">
          <button className="btn ghost" onClick={start}>Try again</button>
          <button className="btn ghost" onClick={() => setState({ kind: 'idle' })}>Close</button>
        </div>
      </div>
    )
  }
  return (
    <div className="auto-card">
      <div className="auto-head">{r.fixed > 0 ? 'Found a layout that follows the rules' : 'Found a better layout'}</div>
      {r.fixed > 0 && (
        <p className="auto-note">
          {r.fixed} flight{r.fixed === 1 ? ' is' : 's are'} on a stand {r.fixed === 1 ? 'it' : 'they'} can't use
          (locked, wrong size or no cargo), so "Now" leaves {r.fixed === 1 ? 'it' : 'them'} out.
        </p>
      )}
      <table className="auto-table">
        <thead><tr><th></th><th>Now</th><th>New</th></tr></thead>
        <tbody>
          <tr title="Landings per game hour as the board shows it (same as the header)">
            <td>Landings/h</td><td>{r.before.landings.toFixed(2)}</td><td className="good">{r.after.landings.toFixed(2)}</td>
          </tr>
          <tr title="Expected landings per hour whatever the arrival times turn out to be, since you can't choose them exactly in the game">
            <td>…any timing</td><td>{r.before.landingsAnyTiming.toFixed(2)}</td><td className="good">{r.after.landingsAnyTiming.toFixed(2)}</td>
          </tr>
          <tr title="Holding per game hour as the board shows it">
            <td>Hold/h</td><td>{fmtDur(r.before.hold)}</td><td>{fmtDur(r.after.hold)}</td>
          </tr>
        </tbody>
      </table>
      <p className="auto-note">
        {r.fixed > 0 && <>{r.fixed} {r.fixed === 1 ? 'moves to a stand it' : 'move to stands they'} can use, </>}
        {r.moved} {r.fixed > 0 ? 'other' : 'flight'}{r.moved === 1 ? '' : 's'} change stand
        {r.newlyPlaced > 0 && <>, {r.newlyPlaced} get placed</>}.
        {r.unplaceable.length > 0 && <> No stand fits {r.unplaceable.join(', ')}.</>}
        {' '}First landings go back to back from 0:00, so no plane waits at an empty stand. Undo reverts it.
      </p>
      <div className="editor-actions">
        <button className="btn primary" onClick={() => apply(r)}>Apply</button>
        <button className="btn ghost" onClick={start}>Try again</button>
        <button className="btn ghost" onClick={() => setState({ kind: 'idle' })}>Discard</button>
      </div>
    </div>
  )
}
