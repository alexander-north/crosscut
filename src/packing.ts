type Piece = { id: string; length: number }
type State = { used: number; index: number; previous?: State }
const eps = 1e-8
const key = (n: number) => Math.round(n * 1e6)

// Work, not time, so the same design always gives the same plan. Large
// enough to settle ordinary projects and small enough to run while typing.
const budget = 400_000

// Choose the pieces that leave the least of one run. The last piece needs no
// kerf when it ends exactly at the end of the run.
function fill(pieces: Piece[], room: number, kerf: number, work: { left: number }) {
  const start: State = { used: 0, index: -1 }
  const states = [start]
  const seen = new Set([0])
  let best = start
  for (let i = 0; i < pieces.length; i++) {
    const { length } = pieces[i]
    for (let j = 0, n = states.length; j < n; j++) {
      if (--work.left < 0) return best
      const from = states[j]
      const end = from.used + length
      if (Math.abs(end - room) < eps) return { used: room, index: i, previous: from }
      const used = end + kerf
      if (used > room + eps || seen.has(key(used))) continue
      seen.add(key(used))
      const next = { used, index: i, previous: from }
      states.push(next)
      if (used > best.used) best = next
    }
  }
  return best
}

// The IDs to cut from each run. Runs reached after the work ends stay empty.
export function pack(pieces: Piece[], rooms: number[], kerf: number, work: { left: number }) {
  let left = [...pieces].sort((a, b) => b.length - a.length)
  const cuts: string[][] = []
  for (const room of rooms) {
    const chosen: Piece[] = []
    for (let s: State | undefined = fill(left, room, kerf, work); s && s.index >= 0; s = s.previous)
      chosen.unshift(left[s.index])
    cuts.push(chosen.map((p) => p.id))
    left = left.filter((p) => !chosen.includes(p))
  }
  return { cuts, left }
}
export const startWork = () => ({ left: budget })
