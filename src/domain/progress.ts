import type { Exercise, Workout } from './types'

export interface Point { at: number; weight: number | null; reps: number }
export type Measure = 'weight' | 'max' | 'reps'

/** Best set of each session, oldest first. Deload weeks are light on purpose, so they are left out. */
export function bestSets(workouts: readonly Workout[], ex: Exercise): Point[] {
  const out: Point[] = []
  for (const w of workouts) {
    if (w.deload) continue
    const sets = w.entries.filter((e) => e.exerciseId === ex.id).flatMap((e) => e.sets.filter((s) => s.status === 'done' && s.reps))
    if (!sets.length) continue
    const heavy = (n: number | null) => (ex.equipment === 'assisted' ? -(n ?? 0) : n ?? 0)
    const top = sets.reduce((a, b) => (heavy(b.weight) - heavy(a.weight) || b.reps! - a.reps!) > 0 ? b : a)
    out.push({ at: Math.max(...sets.map((s) => s.doneAt ?? 0)) || w.finishedAt || 0, weight: ex.equipment === 'bodyweight' ? null : top.weight, reps: top.reps! })
  }
  return out.sort((a, b) => a.at - b.at)
}

/** The first one is shown first. An estimated max needs the whole load, which the app doesn't know for bodyweight lifts. */
export const measuresFor = (ex: Exercise): Measure[] =>
  ex.equipment === 'bodyweight' ? ['reps'] : ex.equipment === 'weighted' || ex.equipment === 'assisted' ? ['weight'] : ['weight', 'max']

/** Epley formula. */
export const estimatedMax = (weight: number, reps: number) => (reps <= 1 ? weight : weight * (1 + reps / 30))
export const valueOf = (p: Point, m: Measure) => (m === 'reps' ? p.reps : m === 'weight' ? p.weight ?? 0 : estimatedMax(p.weight ?? 0, p.reps))

/** 1 when the latest best set beats the first one, -1 when it is behind, 0 when level or too close to call. */
export function trend(points: readonly Point[], ex: Exercise): -1 | 0 | 1 {
  const a = points[0], b = points.at(-1)
  if (!a || !b || a === b) return 0
  const score = (p: Point) => (ex.equipment === 'bodyweight' ? p.reps : measuresFor(ex).includes('max') ? valueOf(p, 'max') : (ex.equipment === 'assisted' ? -1 : 1) * (p.weight ?? 0) + p.reps / 1000)
  const d = score(b) - score(a)
  return Math.abs(d) < 1e-9 ? 0 : d > 0 ? 1 : -1
}
