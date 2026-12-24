import { z } from 'zod'
const dimension = z.number().min(0.000001).max(1e6)
export const blank = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/),
  source: z.enum(['board', 'offcut', 'buy']),
  material: z.string().max(160).regex(/\S/),
  grain: z.enum(['length', 'width']),
  length: dimension,
  width: dimension,
  thickness: dimension,
  order: z.array(z.string().min(1).max(80)).max(500).optional(),
})
export const stockSchema = z
  .strictObject({
    kerf: z.number().min(0).max(1e6),
    trim: z.number().min(0).max(1e6),
    boards: z.array(blank).max(500),
  })
  .refine(
    ({ boards, trim }) =>
      new Set(boards.map((b) => b.id)).size === boards.length &&
      boards.every((b) => b[b.grain] > 2 * trim) &&
      boards.reduce((n, b) => n + (b.order?.length ?? 0), 0) <= 500,
    'Use unique stock IDs, at most 500 placements and leave usable length after both end trims.',
  )
