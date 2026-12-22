import type { Equipment, Exercise, Feedback, Priority, SetRow, SetType } from './types'

/** Pure suggestion logic. The rules, evidence and heuristics are explained in docs/progression.md. */

type Unit = 'lb' | 'kg'

export interface PrescribeInput {
  exercise: Exercise
  plannedSets: number
  setType: SetType
  /** 1-based */
  week: number
  /** Total weeks, including the deload when there is one. */
  weeks: number
  deload: boolean
  priority: Priority
  unit: Unit
  /** Previous performance: last week, or the last hard week of an earlier meso when week is 1. */
  last?: { sets: SetRow[]; feedback: Feedback; rir: number | null }
  /** Soreness reported at the start of the session that followed, if known. Falls back to `last.feedback.soreness`. */
  soreness?: Feedback['soreness']
}

export interface Prescription {
  sets: { type: SetType; weight: number | null; reps: number | null }[]
  reason: string
}

const START_RIR = 3
const MIN_REPS = 5
const MAX_REPS = 30
/** A weight jump above 3% must still leave this many reps. */
const COMFORT_REPS = 8
/** Weight jumps above 10% wait until the lifter reaches this many reps. */
const BIG_JUMP_REPS = 20
const MIN_SETS = 1
const MAX_SETS = 8
/** Stand-in for the body's share of the load on weighted and assisted moves. Only used to judge how big a jump is. */
const NOMINAL_BODYWEIGHT = { lb: 170, kg: 77 }

const DEFAULT_INCREMENT: Record<Unit, Record<Equipment, number>> = {
  lb: { barbell: 5, dumbbell: 5, cable: 5, machine: 5, smith: 5, bodyweight: 5, weighted: 5, assisted: 5, other: 5 },
  kg: { barbell: 2.5, dumbbell: 2, cable: 2.5, machine: 2.5, smith: 2.5, bodyweight: 2.5, weighted: 2.5, assisted: 2.5, other: 2.5 },
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const tidy = (n: number) => Math.round(n * 1000) / 1000
const clampSets = (n: number) => (Number.isFinite(n) ? clamp(Math.round(n), MIN_SETS, MAX_SETS) : MIN_SETS)
const halfSets = (n: number) => Math.max(MIN_SETS, Math.round(n / 2))

export function isDeload(week: number, weeks: number, deload: boolean): boolean {
  return deload && week >= weeks
}

export function targetRir(week: number, weeks: number, deload: boolean): number | null {
  if (isDeload(week, weeks, deload)) return null
  const hardWeeks = deload ? weeks - 1 : weeks
  if (hardWeeks <= 1) return START_RIR
  // Short mesos start closer to failure so effort still climbs one step a week: 2, 1, 0.
  const start = Math.min(START_RIR, hardWeeks - 1)
  const progress = clamp((week - 1) / (hardWeeks - 1), 0, 1)
  return Math.round(start * (1 - progress))
}

export function incrementFor(ex: Exercise, unit: Unit): number {
  const own = ex.increment
  return own !== undefined && Number.isFinite(own) && own > 0 ? own : DEFAULT_INCREMENT[unit][ex.equipment]
}

/** How weight behaves for one exercise. Steps are positive when the exercise gets harder. */
function loadModel(ex: Exercise, unit: Unit) {
  const inc = incrementFor(ex, unit)
  const body = NOMINAL_BODYWEIGHT[unit]
  const assisted = ex.equipment === 'assisted'
  const weighted = ex.equipment === 'weighted'

  /** The load actually moved, for judging percentages. */
  const moved = (w: number) => (assisted ? Math.max(body - w, body * 0.3) : weighted ? body + w : w)

  /** Steps from the weight that was used, so an odd stack or plate offset is kept. */
  const shift = (w: number, steps: number) => {
    const next = tidy(w + (assisted ? -steps : steps) * inc)
    // Help is never raised past the point where it would carry most of the body.
    if (assisted && steps < 0 && next > body * 0.7) return w
    if (assisted || weighted) return Math.max(0, next)
    return next > 0 ? next : Math.min(w, inc)
  }

  const stepsFor = (w: number, share: number, round: (n: number) => number) =>
    Math.max(1, round((moved(w) * share) / inc))

  const ratio = (from: number, to: number) => (moved(from) > 0 ? moved(to) / moved(from) : 1)
  return { assisted, moved, shift, stepsFor, ratio }
}

/** Reps to failure after the load is multiplied by `ratio`, from the Epley formula. */
const convertReps = (toFailure: number, ratio: number) => (30 + toFailure) / ratio - 30

interface Performed { type: SetType; weight: number | null; reps: number; targetWeight: number | null; targetReps: number | null }

const usableWeight = (w: number | null) => (w !== null && Number.isFinite(w) && w >= 0 ? w : null)

/** Done sets with real reps. A missing weight is borrowed from the nearest earlier set, else the first known one. */
function readSets(rows: SetRow[], bodyweight: boolean): Performed[] {
  const done = rows.filter((s) => s.status === 'done' && s.reps !== null && Number.isFinite(s.reps) && s.reps >= 1)
  let known = done.map((s) => usableWeight(s.weight)).find((w) => w !== null) ?? null
  return done.map((s) => {
    known = usableWeight(s.weight) ?? known
    return {
      type: s.type,
      weight: bodyweight ? null : known,
      reps: Math.round(s.reps ?? 1),
      targetWeight: bodyweight ? null : usableWeight(s.targetWeight),
      targetReps: s.targetReps,
    }
  })
}

type Change = -1 | 0 | 1

function setChange(feedback: Feedback, soreness: Feedback['soreness'], priority: Priority, missed: boolean): Change {
  const { joints, workload, pump } = feedback
  if (workload === 3 || joints === 3 || soreness === 3) return -1
  if (priority === 'maintain' || missed || workload === 2 || joints === 2 || soreness === 2) return 0
  const weakPump = pump !== undefined && pump <= 1
  if (priority === 'emphasize') return weakPump || workload === 0 || workload === 1 ? 1 : 0
  // Growing muscles add only when recovery was actually reported.
  return soreness !== undefined && (workload === 0 || weakPump) ? 1 : 0
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function prescribe(input: PrescribeInput): Prescription {
  const { exercise, setType, week, weeks, unit, priority, last } = input
  const deloading = isDeload(week, weeks, input.deload)
  const rir = targetRir(week, weeks, input.deload)
  const planned = clampSets(input.plannedSets)
  const typeAt = (i: number): SetType => (i === 0 ? 'straight' : setType)

  const performed = last ? readSets(last.sets, exercise.equipment === 'bodyweight') : []
  const opener = performed[0]
  if (!last || !opener) {
    const effort = rir === null ? 'keeping it easy' : `with ${plural(rir, 'rep')} in reserve`
    const pick = exercise.equipment === 'bodyweight' ? 'Aim for' : 'Pick a weight you can do for'
    return {
      sets: Array.from({ length: deloading ? halfSets(planned) : planned }, (_, i) => ({ type: typeAt(i), weight: null, reps: null })),
      reason: `${pick} about 8 to 20 reps, ${effort}.`,
    }
  }

  const model = loadModel(exercise, unit)
  /** Match sets share one weight. If they went heavier partway, that is the new working weight. */
  const first = setType === 'myorep-match'
    ? performed.reduce((a, s) => (a.weight !== null && s.weight !== null && model.moved(s.weight) > model.moved(a.weight) ? s : a), opener)
    : opener
  const joints = last.feedback.joints ?? 0
  const restart = week <= 1
  const when = restart ? 'last time' : 'last week'
  const lastRir = last.rir ?? (restart ? 0 : (targetRir(week - 1, weeks, input.deload) ?? 0))
  /** Only straight sets are progressed one by one. Rest-pause rows follow the first set. */
  const base = setType === 'straight' ? performed.filter((s, i) => i === 0 || s.type === 'straight') : [first]

  // Sets the user stopped short of don't count. Without any feedback, rows never touched still do.
  const answered = Object.values(last.feedback).some((v) => v !== undefined)
  const doneCount = last.sets.filter((s) => s.status === 'done').length
  const previousCount = answered ? doneCount : last.sets.filter((s) => s.status !== 'skipped').length

  /** Apply one weight step count and a rep rule to every row, then lay out `count` rows. */
  const build = (count: number, steps: number, repsFor: (s: Performed, ratio: number) => number) => {
    const rows: Prescription['sets'] = []
    for (let i = 0; i < count; i++) {
      const source = base[i]
      const prev = rows[i - 1]
      const head = rows[0]
      if (source) {
        const weight = source.weight === null ? null : model.shift(source.weight, steps)
        const ratio = source.weight === null || weight === null ? 1 : model.ratio(source.weight, weight)
        rows.push({ type: typeAt(i), weight, reps: repsFor(source, ratio) })
      } else if (setType === 'straight') {
        const floor = deloading ? 1 : MIN_REPS
        rows.push({ type: 'straight', weight: prev?.weight ?? null, reps: Math.max(floor, (prev?.reps ?? floor) - 1) })
      } else {
        const top = head?.reps ?? MIN_REPS
        rows.push({ type: setType, weight: head?.weight ?? null, reps: setType === 'myorep-match' ? top : miniReps(i, top) })
      }
    }
    return rows
  }

  /** Rest-pause sets: what they managed last time, or about a third of the first set. */
  const miniReps = (i: number, top: number) => {
    const before = performed[i]
    if (deloading) return clamp(Math.round(top * 0.3), 1, 3)
    const wanted = before?.type === 'myorep' ? before.reps : Math.round(top * 0.3)
    return Math.min(top, clamp(wanted, 3, Math.max(5, Math.round(top / 2))))
  }

  if (deloading || rir === null) {
    const steps = first.weight === null ? 0 : -model.stepsFor(first.weight, 0.1, Math.round)
    return {
      sets: build(halfSets(clampSets(previousCount)), steps, (s) => clamp(Math.round(s.reps / 2), 1, MAX_REPS / 2)),
      reason: 'Recovery week, so about half the sets and reps with an easy effort.',
    }
  }

  const eased = lastRir - rir
  /** Reps to add at the same weight. Going closer to failure counts as the progress, so it is not added on top. */
  const gain = eased === 0 ? 1 : Math.min(eased, START_RIR)

  /** Average reps short of target, allowing for a heavier weight than planned. A lighter one is taken as the new normal. */
  const shortfalls = base.flatMap((s) => {
    if (s.targetReps === null || !Number.isFinite(s.targetReps)) return []
    const ratio = s.weight !== null && s.targetWeight ? model.ratio(s.targetWeight, s.weight) : 1
    const expected = ratio > 1 ? convertReps(s.targetReps + lastRir, ratio) - lastRir : s.targetReps
    return [expected - s.reps]
  })
  const miss = shortfalls.length ? shortfalls.reduce((a, b) => a + b, 0) / shortfalls.length : 0
  const missedBadly = !restart && miss >= 1.5

  const land = (s: Performed, ratio: number, added: number) =>
    s.reps + added - (s.reps + lastRir - convertReps(s.reps + lastRir, ratio))
  /** Keeps 5 to 30 reps, without asking someone who managed 2 to jump straight to 5. */
  const tidyReps = (n: number, s: Performed) =>
    clamp(Math.round(n), Math.min(MIN_REPS, s.reps + (gain > 0 && !missedBadly ? 1 : 0)), s.weight === null ? Math.max(MAX_REPS, s.reps) : MAX_REPS)

  const change = restart ? 0 : setChange(last.feedback, input.soreness ?? last.feedback.soreness, priority, missedBadly)
  const count = restart ? planned : clampSets(previousCount + change)
  const added = restart ? 0 : count - clampSets(previousCount)
  const setNote = added > 0 ? ', plus one set' : added < 0 ? ', with one less set' : ''
  const finish = (sets: Prescription['sets'], reason: string): Prescription => ({ sets, reason: `${reason}${setNote}.` })

  const weight = first.weight
  const amount = (w: number, steps: number) => `${tidy(Math.abs(model.shift(w, steps) - w))} ${unit}`
  const lighter = (w: number, steps: number) => model.assisted ? `${amount(w, steps)} more help` : `Down ${amount(w, steps)}`

  if (joints >= 3) {
    const steps = weight === null ? 0 : -model.stepsFor(weight, 0.1, Math.round)
    const moved = weight !== null && model.shift(weight, steps) !== weight
    const sets = build(count, steps, (s) =>
      tidyReps(moved ? s.reps + Math.min(0, gain) : Math.min(s.reps * 0.8, s.reps + gain), s))
    return finish(sets, moved ? `${lighter(weight, steps)} because your joints hurt a lot ${when}` : `Fewer reps because your joints hurt a lot ${when}`)
  }

  if (missedBadly) {
    if (weight !== null && miss >= 3) {
      const steps = -model.stepsFor(weight, 0.05, Math.round)
      const next = model.shift(weight, steps)
      const ratio = model.ratio(weight, next)
      if (next !== weight && ratio >= 0.85) {
        return finish(build(count, steps, (s, r) => tidyReps(land(s, r, Math.min(0, gain)), s)), `${lighter(weight, steps)} because ${when} fell well short of target`)
      }
    }
  } else if (!restart && gain > 0 && joints < 2 && weight !== null && weight > 0 && miss <= 0.5) {
    const steps = model.stepsFor(weight, 0.025, Math.floor)
    const next = model.shift(weight, steps)
    const jump = model.ratio(weight, next) - 1
    const floor = jump <= 0.03 ? MIN_REPS : COMFORT_REPS
    const ready = jump > 0 && (jump <= 0.1 || first.reps >= BIG_JUMP_REPS)
    const fits = base.every((s, i) => {
      const to = s.weight === null ? null : model.shift(s.weight, steps)
      const ratio = s.weight === null || to === null ? 1 : model.ratio(s.weight, to)
      return Math.round(land(s, ratio, gain)) >= (i === 0 ? floor : MIN_REPS)
    })
    if (ready && fits) {
      const why = shortfalls.length === 0 ? `based on what you did ${when}`
        : shortfalls.every((n) => n <= 0) ? `because you hit every target ${when}` : `because you were on target ${when}`
      const move = model.assisted ? `${amount(weight, steps)} less help` : `Up ${amount(weight, steps)}`
      return finish(build(count, steps, (s, r) => tidyReps(land(s, r, gain), s)), `${move} ${why}`)
    }
  }

  // Same weight, unless that would push the reps too low.
  const repGain = missedBadly ? Math.min(0, gain) : gain
  let steps = 0
  if (weight !== null && weight > 0) {
    const floor = restart && first.reps >= COMFORT_REPS ? COMFORT_REPS : MIN_REPS
    while (steps > -MAX_REPS) {
      const now = model.shift(weight, steps)
      if (Math.round(land(first, model.ratio(weight, now), repGain)) >= floor) break
      const next = model.shift(weight, steps - 1)
      if (next === now || model.ratio(weight, next) < 0.75) break
      steps--
    }
  }
  const sets = build(count, steps, (s, r) => tidyReps(land(s, r, repGain), s))
  const more = (sets[0]?.reps ?? first.reps) - first.reps

  if (restart) return finish(sets, `Starting back with ${plural(rir, 'rep')} in reserve, based on your last block`)
  if (weight !== null && steps < 0) return finish(sets, `${lighter(weight, steps)} to keep you at ${MIN_REPS} reps or more`)
  if (missedBadly) return finish(sets, `Holding steady because ${when} fell short of target`)
  const same = weight === null ? '' : 'Same weight, '
  const sentence = more > 0 ? `${same}${plural(more, 'more rep')} than ${when}`
    : more < 0 ? `${same}fewer reps than ${when}` : `${same}same reps as ${when}`
  const pain = joints === 2 && weight !== null ? ' to go easy on your joints' : ''
  return finish(sets, sentence.charAt(0).toUpperCase() + sentence.slice(1) + pain)
}
