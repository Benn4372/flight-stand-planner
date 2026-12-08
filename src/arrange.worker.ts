import { autoArrange } from './arrange'
import type { Plan } from './model'

// Runs the search off the main thread so the page stays responsive.
self.onmessage = (e: MessageEvent<{ plan: Plan; seed: number }>) => {
  const result = autoArrange(e.data.plan, (fraction) => self.postMessage({ type: 'progress', fraction }), e.data.seed)
  self.postMessage({ type: 'done', result })
}
