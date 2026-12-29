import type { Exercise, SetRow, Workout } from './types'
import { estimatedMax } from './progress'

type Best = { weight: number | null; reps: number }
export interface Lift { exercise: Exercise; best: Best; before?: Best; change: 'Heavier' | 'More reps' | 'Up' | 'Same' | 'Down' | null }
export const isUp = (c: Lift['change']) => c === 'Heavier' || c === 'More reps' || c === 'Up'
export interface Recap { sets: number; reps: number; /** Null when nothing loaded was lifted. */ volume: number | null; minutes: number | null; lifts: Lift[]; up: number; line: string }

const score = (b: Best, ex: Exercise) =>
  ex.equipment === 'bodyweight' ? b.reps : ex.equipment === 'assisted' ? b.reps / 1000 - (b.weight ?? 0) : ex.equipment === 'weighted' ? (b.weight ?? 0) + b.reps / 1000 : estimatedMax(b.weight ?? 0, b.reps)

const bestOf = (sets: readonly { weight: number | null; reps: number | null }[], ex: Exercise): Best | undefined =>
  sets.filter((s): s is Best => !!s.reps).reduce<Best | undefined>((a, b) => (!a || score(b, ex) > score(a, ex) ? { weight: b.weight, reps: b.reps } : a), undefined)

/** What a finished workout amounted to, told from what was logged and nothing more. */
export function recap(w: Workout, exerciseOf: (id: string) => Exercise): Recap {
  const done = (sets: SetRow[]) => sets.filter((s) => s.status === 'done')
  const lifts: Lift[] = []
  let volume = 0
  for (const e of w.entries) {
    const exercise = exerciseOf(e.exerciseId)
    const sets = done(e.sets)
    const best = bestOf(sets, exercise)
    if (!best) continue
    if (exercise.equipment !== 'bodyweight' && exercise.equipment !== 'assisted') for (const s of sets) volume += (s.weight ?? 0) * (s.reps ?? 0)
    const before = bestOf(e.last ?? [], exercise)
    const d = before ? score(best, exercise) - score(before, exercise) : 0
    // More weight for fewer reps is what the plan asks for, so it is never called a step down.
    const heavier = !!before && exercise.equipment !== 'assisted' && (best.weight ?? 0) > (before.weight ?? 0)
    lifts.push({ exercise, best, before, change: !before || w.deload ? null : heavier ? 'Heavier' : Math.abs(d) < 1e-9 ? 'Same' : d < 0 ? 'Down' : best.weight === before.weight ? 'More reps' : 'Up' })
  }
  const all = w.entries.flatMap((e) => done(e.sets))
  const times = all.flatMap((s) => (s.doneAt ? [s.doneAt] : []))
  const span = times.length > 1 ? Math.round((Math.max(...times) - Math.min(...times)) / 6e4) : 0
  const up = lifts.filter((l) => isUp(l.change)).length
  const compared = lifts.filter((l) => l.change !== null).length
  const line = w.deload ? 'Easy work, done on purpose. This is the week your body catches up.'
    : !compared ? 'Good start. These are the numbers to beat.'
    : up === compared && up > 1 ? `All ${up} lifts are up on last time.`
    : up ? up === 1 ? '1 lift is up on last time.' : `${up} lifts are up on last time.`
    : lifts.some((l) => l.change === 'Same') ? 'You held your numbers, and the work still counts.'
    : 'Numbers dipped today. That happens in a hard block, and the work still counts.'
  return { sets: all.length, reps: all.reduce((n, s) => n + (s.reps ?? 0), 0), volume: volume > 0 ? Math.round(volume) : null, minutes: span >= 5 && span <= 300 ? span : null, lifts, up, line }
}
