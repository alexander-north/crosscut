import type { Design } from './model'

const limit = 80
const pause = 600
export type Step = { key: string; at: number } | null
export const same = (a: Design, b: Design) => JSON.stringify(a) === JSON.stringify(b)

// Consecutive nudges with one key become a single undo step. Any other edit,
// or a pause, starts a new one.
export function record(history: Design[], before: Design, after: Design, last: Step, key = '', at = Date.now()) {
  const merge = !!key && last?.key === key && at - last.at <= pause && history.length > 0
  const step: Step = key ? { key, at } : null
  if (!merge) return { history: [...history.slice(1 - limit), before], step }
  // Nudged back to where it began, so there is nothing left to undo.
  if (same(history.at(-1)!, after)) return { history: history.slice(0, -1), step: null }
  return { history, step }
}
