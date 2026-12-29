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

/** One number per session that rises with weight and with reps, whatever the equipment. */
const score = (p: Point, ex: Exercise) => (ex.equipment === 'bodyweight' ? p.reps : measuresFor(ex).includes('max') ? valueOf(p, 'max') : (ex.equipment === 'assisted' ? -1 : 1) * (p.weight ?? 0) + p.reps / 1000)
const near = (d: number) => Math.abs(d) < 1e-9

/** 1 when the latest best set beats the first one, -1 when it is behind, 0 when level or too close to call. */
export function trend(points: readonly Point[], ex: Exercise): -1 | 0 | 1 {
  const a = points[0], b = points.at(-1)
  if (!a || !b || a === b) return 0
  const d = score(b, ex) - score(a, ex)
  return near(d) ? 0 : d > 0 ? 1 : -1
}

/**
 * You against you, in one line. Counts from the first session of this meso, or from the session before when this is the first.
 * A dip is never pointed out: the line falls back to the best so far. Null until there are two sessions.
 */
export function standing(workouts: readonly Workout[], ex: Exercise, mesoId: string, unit: 'lb' | 'kg'): string | null {
  const points = bestSets(workouts, ex)
  const now = points.at(-1)
  if (!now || points.length < 2) return null
  const mine = workouts.filter((w) => w.mesoId === mesoId && !w.deload)
  const here = bestSets(mine, ex)
  const base = here.length > 1 ? here[0]! : points.at(-2)!
  const first = here.length > 1 && mine.find((w) => bestSets([w], ex)[0]?.at === base.at)
  const since = first ? `week ${first.week}` : 'last time'
  const others = points.slice(0, -1)
  const top = points.reduce((a, b) => (score(b, ex) > score(a, ex) ? b : a))
  const isBest = others.every((p) => score(now, ex) - score(p, ex) > 1e-9)
  const best = `Best so far: ${top.weight === null ? `${top.reps} reps` : `${Math.round(top.weight * 100) / 100} × ${top.reps}`}`
  const d = score(now, ex) - score(base, ex)
  if (near(d)) return `Level with ${since}. ${best}`
  if (d < 0) return best
  let gain: string
  if (measuresFor(ex).includes('max') && score(base, ex) > 0) {
    const pct = Math.round((d / score(base, ex)) * 100)
    gain = pct ? `up ${pct}%` : 'up a little'
  } else {
    const kg = Math.round(((now.weight ?? 0) - (base.weight ?? 0)) * 100) / 100, reps = now.reps - base.reps
    gain = kg ? (ex.equipment === 'assisted' ? `${-kg} ${unit} less help` : `up ${kg} ${unit}`) : `up ${reps} rep${reps === 1 ? '' : 's'}`
  }
  return isBest ? `Your best yet, ${gain} since ${since}` : `${gain.replace(/^u/, 'U')} since ${since}. ${best}`
}
