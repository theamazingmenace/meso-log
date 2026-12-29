import type { Exercise } from './types'

type Unit = 'lb' | 'kg'
export const PLATES: Record<Unit, number[]> = { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] }
export const BARS: Record<Unit, number[]> = { lb: [0, 15, 25, 35, 45, 55, 65, 75], kg: [0, 7, 10, 15, 20, 25, 30, 35] }

/** Only these load plates on two sides. */
export const takesPlates = (ex: Exercise) => ['barbell', 'smith', 'machine', 'other'].includes(ex.equipment)
/** Machines and Smith bars vary, so nothing is added for them until the user says so. */
export const barFor = (ex: Exercise, unit: Unit) => ex.bar ?? (ex.equipment === 'barbell' ? (unit === 'lb' ? 45 : 20) : 0)

const tidy = (n: number) => Math.round(n * 100) / 100
export const totalOf = (perSide: readonly number[], bar: number) => tidy(bar + 2 * perSide.reduce((a, b) => a + b, 0))

/** Fewest plates per side for a total, heaviest first. Null when these plates can't make it. */
export function platesFor(total: number, bar: number, unit: Unit): number[] | null {
  let left = tidy((total - bar) / 2)
  if (left < 0) return null
  const out: number[] = []
  for (const p of PLATES[unit]) while (left >= p && out.length < 14) { out.push(p); left = tidy(left - p) }
  return left === 0 ? out : null
}
