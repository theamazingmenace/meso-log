import type { Exercise } from './types'

type Unit = 'lb' | 'kg'
export const PLATES: Record<Unit, number[]> = { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] }
export const BARS: Record<Unit, number[]> = { lb: [0, 15, 25, 35, 45, 55, 65, 75], kg: [0, 7, 10, 15, 20, 25, 30, 35] }

export const MOST_PLATES = 30

/** Only these load plates. */
export const takesPlates = (ex: Exercise) => ['barbell', 'smith', 'machine', 'other'].includes(ex.equipment)
/** Everything else takes plates in pairs. */
const loadsOneSpot = (ex: Exercise) => /landmine|t-?bar row/i.test(ex.name)
/** Typical weights for the special bars. Machines and Smith bars vary, so nothing is added for them until the user says so. */
export function barFor(ex: Exercise, unit: Unit): number {
  if (ex.bar !== undefined) return ex.bar
  if (ex.equipment !== 'barbell') return 0
  const [lb, kg] = /\bez\b/i.test(ex.name) ? [25, 10] : /trap bar/i.test(ex.name) ? [55, 25] : /safety bar/i.test(ex.name) ? [65, 30] : [45, 20]
  return unit === 'lb' ? lb! : kg!
}

const tidy = (n: number) => Math.round(n * 100) / 100
export const totalOf = (plates: readonly number[], bar: number) => tidy(bar + plates.reduce((a, b) => a + b, 0))

/** Every plate for a total, heaviest first and in pairs. Null when these plates can't make it. */
export function platesFor(total: number, bar: number, unit: Unit, ex: Exercise): number[] | null {
  const sides = loadsOneSpot(ex) ? 1 : 2
  let left = tidy((total - bar) / sides)
  if (left < 0) return null
  const out: number[] = []
  for (const p of PLATES[unit]) while (left >= p && out.length < MOST_PLATES) { for (let i = 0; i < sides; i++) out.push(p); left = tidy(left - p) }
  return left === 0 ? out : null
}
