import type { Entry, Exercise, Feedback, SetRow, Workout } from './types'
import type { Intent } from '../voice/parse'
import { confirmLog, describeExercise, notUnderstood } from '../voice/reply'
import { newId } from './id'
import { barFor } from './plates'

/** Pure edits to one workout. Every function returns a new workout. */

export const mapEntry = (w: Workout, entryId: string, fn: (e: Entry) => Entry): Workout =>
  ({ ...w, entries: w.entries.map((e) => (e.id === entryId ? fn(e) : e)) })

const mapSet = (e: Entry, setId: string, fn: (s: SetRow) => SetRow): Entry =>
  ({ ...e, sets: e.sets.map((s) => (s.id === setId ? fn(s) : s)) })

export const nextSet = (e: Entry | undefined) => e?.sets.find((s) => s.status === 'todo')
export const setsLeft = (e: Entry) => e.sets.filter((s) => s.status === 'todo').length
export const entryFinished = (e: Entry) => e.sets.length > 0 && setsLeft(e) === 0
export const shownWeight = (s: SetRow) => s.weight ?? s.targetWeight
export const shownReps = (s: SetRow) => s.reps ?? s.targetReps

/** The exercise the user is on: the one they picked, else the first with sets left. */
export const currentEntry = (w: Workout, pickedId?: string | null): Entry | undefined =>
  w.entries.find((e) => e.id === pickedId && setsLeft(e) > 0) ?? w.entries.find((e) => setsLeft(e) > 0)

export const entryAfter = (w: Workout, id: string): Entry | undefined => {
  const i = w.entries.findIndex((e) => e.id === id)
  return [...w.entries.slice(i + 1), ...w.entries.slice(0, i)].find((e) => setsLeft(e) > 0)
}

export const isTouched = (w: Workout) =>
  !!w.edited || !!w.note || w.bodyweight !== undefined ||
  w.entries.some((e) => e.note || e.revertTo || Object.keys(e.feedback).length > 0 || e.sets.some((s) => s.status !== 'todo' || s.weight !== null || s.reps !== null))

export function logSet(w: Workout, entryId: string, setId: string, done: { weight: number | null; reps: number; rir?: number }): Workout {
  return mapEntry(w, entryId, (e) => {
    const at = e.sets.findIndex((s) => s.id === setId)
    const before = e.sets[at]
    if (!before) return e
    const isNew = before.status !== 'done'
    const changedLoad = done.weight !== before.targetWeight
    const opens = at === e.sets.findIndex((s) => s.type === 'straight')
    return {
      ...e,
      sets: e.sets.map((s, i) => {
        if (i === at) return { ...s, ...done, status: 'done' as const, doneAt: isNew ? Date.now() : s.doneAt }
        // Match sets repeat the first set, so they come ready to log.
        if (opens && i > at && s.status === 'todo' && s.type === 'myorep-match') return { ...s, weight: done.weight, reps: done.reps }
        // Only the shown numbers change: targets stay as suggested, so fewer reps later is not read as a miss.
        // A weight the app did not suggest carries down to the sets still to do.
        if (isNew && changedLoad && i > at && s.status === 'todo') return { ...s, weight: done.weight, reps: s.type === 'myorep-match' ? shownReps(s) : done.reps }
        return s
      }),
    }
  })
}

export const reopenSet = (w: Workout, entryId: string, setId: string) =>
  mapEntry(w, entryId, (e) => mapSet(e, setId, (s) => ({ ...s, status: 'todo', doneAt: undefined, rir: undefined })))
export const skipSet = (w: Workout, entryId: string, setId: string) =>
  mapEntry(w, entryId, (e) => mapSet(e, setId, (s) => ({ ...s, status: 'skipped' })))
export const removeSet = (w: Workout, entryId: string, setId: string) =>
  mapEntry(w, entryId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }))

const extraSet = (e: Entry): SetRow => {
  const prev = e.sets.at(-1)
  return {
    id: newId(), type: prev && e.sets.length === 1 ? 'straight' : prev?.type ?? 'straight', status: 'todo', targetWeight: null, targetReps: null,
    weight: prev ? shownWeight(prev) : null, reps: prev ? shownReps(prev) : null,
  }
}
export const addSet = (w: Workout, entryId: string) => mapEntry(w, entryId, (e) => ({ ...e, sets: [...e.sets, extraSet(e)] }))

export function setRemaining(w: Workout, entryId: string, n: number): Workout {
  return mapEntry(w, entryId, (e) => {
    let keep = n
    let next: Entry = { ...e, sets: e.sets.map((s) => (s.status !== 'todo' ? s : keep-- > 0 ? s : { ...s, status: 'skipped' as const })) }
    while (setsLeft(next) < Math.min(n, 12)) next = { ...next, sets: [...next.sets, extraSet(next)] }
    return next
  })
}

/** The first set stays straight: it is the activation set the others build on. */
export const setTypeFor = (w: Workout, entryId: string, type: SetRow['type']) =>
  mapEntry(w, entryId, (e) => {
    const first = e.sets[0]
    const copy = type === 'myorep-match' && first?.status === 'done' ? { weight: first.weight, reps: first.reps } : {}
    return { ...e, sets: e.sets.map((s, i) => (i === 0 ? { ...s, type: 'straight' as const } : { ...s, type, ...(s.status === 'todo' ? copy : {}) })) }
  })

/** Pump, workload and soreness are about a muscle, so the answer goes on each of its exercises. */
export function answer(w: Workout, entryId: string, patch: Feedback, sameMuscle: (exerciseId: string) => boolean): Workout {
  const { joints, ...muscle } = patch
  return {
    ...w,
    entries: w.entries.map((e) => {
      const own = e.id === entryId && joints !== undefined ? { joints } : {}
      return { ...e, feedback: { ...e.feedback, ...(sameMuscle(e.exerciseId) ? muscle : {}), ...own } }
    }),
  }
}

const lastDone = (w: Workout) => {
  let best: { entry: Entry; set: SetRow } | undefined
  for (const entry of w.entries) for (const set of entry.sets) if (set.status === 'done' && (set.doneAt ?? 0) >= (best?.set.doneAt ?? 0)) best = { entry, set }
  return best
}

export interface VoiceResult {
  workout: Workout
  pickedId: string | null
  reply: string
  /** Standing notes to save on exercises. */
  pins: { exerciseId: string; text: string }[]
  finish: boolean
}

/** Runs what was said against the workout and says back what happened. */
export function applyIntents(start: Workout, picked: string | null, intents: Intent[], getExercise: (id: string) => Exercise, unit: 'lb' | 'kg'): VoiceResult {
  let w = start
  let pickedId = picked
  const says: string[] = []
  const pins: VoiceResult['pins'] = []
  let finish = false
  let logged: { entryId: string; weight: number | null; reps: number } | null = null
  const name = (e: Entry) => getExercise(e.exerciseId).name

  const describe = (e: Entry) => {
    const set = nextSet(e)
    const top = e.last?.[0]
    return describeExercise({
      name: name(e), setsLeft: setsLeft(e), unit,
      lastWeight: top?.weight, lastReps: top?.reps,
      targetWeight: set && shownWeight(set), targetReps: set && shownReps(set),
      setType: e.sets.find((s, i) => i > 0 && s.type !== 'straight')?.type ?? 'straight',
    })
  }
  /** Right after an exercise is finished, "one more set" or a note is about that one, not the next. */
  const about = (e: Entry | undefined) => {
    if (logged) return w.entries.find((x) => x.id === logged!.entryId)
    if (e && (e.id === pickedId || e.sets.some((s) => s.status === 'done'))) return e
    return lastDone(w)?.entry ?? e
  }
  const byName = (n: string) => w.entries.find((e) => name(e).toLowerCase() === n.toLowerCase())

  for (const it of intents) {
    const entry = currentEntry(w, pickedId)
    switch (it.kind) {
      case 'log': {
        if (!entry) { says.push('Every set is done. Say "one more set" to add one.'); break }
        for (let i = 0; i < Math.min(it.count ?? 1, 12); i++) {
          const now = w.entries.find((e) => e.id === entry.id)!
          let set = nextSet(now)
          if (!set) { w = addSet(w, entry.id); set = nextSet(w.entries.find((e) => e.id === entry.id))! }
          const reps = it.reps ?? shownReps(set)
          const bodyweight = getExercise(entry.exerciseId).equipment === 'bodyweight'
          const said = it.weight === undefined ? undefined : it.weight + (it.perSide ? barFor(getExercise(entry.exerciseId), unit) : 0)
          const weight = bodyweight ? null : said ?? shownWeight(set)
          if (reps === null) { says.push('How many reps?'); break }
          if (weight === null && !bodyweight) { says.push('What weight? Say it like 130 for 8.'); break }
          w = logSet(w, entry.id, set.id, { weight, reps, ...(it.rir !== undefined ? { rir: it.rir } : {}) })
          pickedId = entry.id
          logged = { entryId: entry.id, weight, reps }
        }
        break
      }
      case 'remaining':
      case 'add-set': {
        const target = about(entry)
        if (!target) break
        w = it.kind === 'add-set' ? addSet(w, target.id) : setRemaining(w, target.id, it.sets)
        pickedId = target.id
        if (!logged) {
          const n = setsLeft(w.entries.find((e) => e.id === target.id)!)
          says.push(n === 0 ? 'Okay, no more sets there.' : `Okay, ${n} set${n === 1 ? '' : 's'} to go.`)
        }
        break
      }
      case 'fix': {
        const last = lastDone(w)
        if (!last) { says.push('Nothing is logged yet.'); break }
        const weight = it.weight ?? last.set.weight
        const reps = it.reps ?? last.set.reps ?? 0
        w = logSet(w, last.entry.id, last.set.id, { weight, reps })
        // The sets still to do had copied the wrong weight.
        if (it.weight !== undefined) w = mapEntry(w, last.entry.id, (e) => ({ ...e, sets: e.sets.map((s) => (s.status === 'todo' ? { ...s, weight } : s)) }))
        says.push(`Fixed. ${weight === null ? `${reps} reps` : `${weight} for ${reps}`}.`)
        logged = null
        break
      }
      case 'bodyweight': {
        w = { ...w, bodyweight: it.weight }
        says.push(`Bodyweight ${it.weight}.`)
        break
      }
      case 'undo': {
        const last = lastDone(w)
        if (!last) { says.push('Nothing to undo.'); break }
        w = reopenSet(w, last.entry.id, last.set.id)
        pickedId = last.entry.id
        logged = null
        says.push('Okay, took that set back.')
        break
      }
      case 'goto': {
        const e = byName(it.exercise)
        if (!e) { says.push(`${it.exercise} isn't in this workout.`); break }
        pickedId = e.id
        if (intents.length === 1) says.push(describe(e))
        break
      }
      case 'skip': {
        if (!entry) break
        const set = nextSet(entry)
        if (it.target === 'exercise') { w = setRemaining(w, entry.id, 0); pickedId = null }
        else if (set) w = skipSet(w, entry.id, set.id)
        const now = currentEntry(w, pickedId)
        says.push(now && setsLeft(now) ? `Skipped. ${describe(now)}` : 'Skipped.')
        break
      }
      case 'note': {
        const target = about(entry)
        if (!target) break
        if (it.pin) pins.push({ exerciseId: target.exerciseId, text: it.text })
        else w = mapEntry(w, target.id, (e) => ({ ...e, note: e.note ? `${e.note}\n${it.text}` : it.text }))
        says.push(it.pin ? `Pinned to ${name(target)}.` : `Noted on ${name(target)}.`)
        break
      }
      case 'ask': {
        const named = it.exercise ? byName(it.exercise) : undefined
        if (it.what === 'plan') {
          const left = w.entries.filter((e) => setsLeft(e) > 0)
          says.push(left.length ? `${left.length} to go: ${left.map(name).join(', ')}.` : 'All done for today.')
        } else if (it.what === 'last-time') {
          const e = named ?? entry
          says.push(!e?.last?.length ? 'No earlier sets for that one.' : `Last time: ${e.last.map((s) => (s.weight === null ? `${s.reps}` : `${s.weight} for ${s.reps}`)).join(', ')}.`)
        } else if (it.what === 'left') {
          const n = entry ? setsLeft(entry) : 0
          says.push(n ? `${n} set${n === 1 ? '' : 's'} left on ${name(entry!)}.` : 'No sets left here.')
        } else {
          const e = named ?? (it.what === 'first' ? w.entries[0] : it.what === 'next' && entry && (setsLeft(entry) === 0 || !logged && entry.sets.some((s) => s.status !== 'todo')) ? entryAfter(w, entry.id) : entry)
          if (e && setsLeft(e)) { pickedId = e.id; says.push(describe(e)) } else says.push(e ? describe(e) : 'That was the last exercise.')
        }
        break
      }
      case 'finish': finish = true; break
    }
  }

  if (logged) {
    const e = w.entries.find((x) => x.id === logged!.entryId)!
    const after = setsLeft(e) === 0 ? entryAfter(w, e.id) : undefined
    says.unshift(confirmLog({ weight: logged.weight, reps: logged.reps, setsLeft: setsLeft(e), nextExercise: after && name(after), unit }))
  }
  // Move on by itself once an exercise is finished.
  const now = w.entries.find((e) => e.id === pickedId)
  if (now && setsLeft(now) === 0) pickedId = null
  return { workout: w, pickedId, reply: says.join(' ') || (finish ? '' : notUnderstood()), pins, finish }
}
