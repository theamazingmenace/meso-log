import type { Exercise } from './types'

type Unit = 'lb' | 'kg'
export const PLATES: Record<Unit, number[]> = { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] }
export const BARS: Record<Unit, number[]> = { lb: [0, 15, 25, 35, 45, 55, 65, 75], kg: [0, 7, 10, 15, 20, 25, 30, 35] }

/** Only these load plates on two sides. */
export const takesPlates = (ex: Exercise) => ['barbell', 'smith', 'machine', 'other'].includes(ex.equipment)
const isLandmine = (ex: Exercise) => /landmine/i.test(ex.name)
export const loadsOneEnd = (ex: Exercise) => ex.oneEnd ?? (isLandmine(ex) || /t-?bar row/i.test(ex.name))
/** Typical weights for the special bars. Machines and Smith bars vary, so nothing is added for them until the user says so. */
export function barFor(ex: Exercise, unit: Unit): number {
  if (ex.bar !== undefined) return ex.bar
  if (ex.equipment !== 'barbell') return 0
  const [lb, kg] = /\bez\b/i.test(ex.name) ? [25, 10] : /trap bar/i.test(ex.name) ? [55, 25] : /safety bar/i.test(ex.name) ? [65, 30] : [45, 20]
  return unit === 'lb' ? lb! : kg!
}

const tidy = (n: number) => Math.round(n * 100) / 100
export const totalOf = (perSide: readonly number[], bar: number, sides = 2) => tidy(bar + sides * perSide.reduce((a, b) => a + b, 0))

/** Fewest plates per side for a total, heaviest first. Null when these plates can't make it. */
export function platesFor(total: number, bar: number, unit: Unit, sides = 2): number[] | null {
  let left = tidy((total - bar) / sides)
  if (left < 0) return null
  const out: number[] = []
  for (const p of PLATES[unit]) while (left >= p && out.length < 14) { out.push(p); left = tidy(left - p) }
  return left === 0 ? out : null
}
