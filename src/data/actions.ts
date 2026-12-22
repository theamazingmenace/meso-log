import type { Entry, Exercise, Meso, PlanDay, PlanSlot, SetType, Workout } from '../domain/types'
import { newId } from '../domain/id'
import { isDeload, prescribe, targetRir } from '../domain/progression'
import { isTouched } from '../domain/session'
import { db, exerciseIn, getExercises, getSettings, type ExerciseMap } from './db'

type Performance = { entry: Entry; rir: number | null; at: number }

/** Latest hard (not deload) performance of an exercise, in any meso. */
async function latest(exerciseId: string, skipWorkoutId?: string): Promise<Performance | undefined> {
  const mesos = new Map((await db.mesos.toArray()).map((m) => [m.id, m]))
  let best: Performance | undefined
  await db.workouts.each((w) => {
    const m = mesos.get(w.mesoId)
    if (!m || w.id === skipWorkoutId || isDeload(w.week, m.weeks, m.deload)) return
    for (const entry of w.entries) {
      if (entry.exerciseId !== exerciseId) continue
      const at = Math.max(0, ...entry.sets.map((s) => (s.status === 'done' ? s.doneAt ?? 1 : 0)))
      if (at > (best?.at ?? 0)) best = { entry, at, rir: targetRir(w.week, m.weeks, m.deload) }
    }
  })
  return best
}

async function buildEntry(slot: { exerciseId: string; setType: SetType; sets: number }, meso: Meso, week: number, map: ExerciseMap, unit: 'lb' | 'kg', prev?: Performance): Promise<Entry> {
  const exercise = exerciseIn(map, slot.exerciseId)
  const last = prev?.entry.sets.some((s) => s.status === 'done') ? prev : await latest(slot.exerciseId)
  const p = prescribe({
    exercise, plannedSets: slot.sets, setType: slot.setType, week, weeks: meso.weeks, deload: meso.deload,
    priority: meso.priorities[exercise.muscle] ?? 'grow', unit,
    last: last && { sets: last.entry.sets, feedback: last.entry.feedback, rir: last.rir },
    soreness: last?.entry.feedback.soreness,
  })
  return {
    id: newId(), exerciseId: slot.exerciseId, feedback: {}, reason: p.reason,
    last: last?.entry.sets.filter((s) => s.status === 'done').map(({ weight, reps }) => ({ weight, reps })),
    sets: p.sets.map((s) => ({ id: newId(), type: s.type, targetWeight: s.weight, targetReps: s.reps, weight: null, reps: null, status: 'todo' })),
  }
}

const typeOf = (e: Entry): SetType => e.sets.find((s, i) => i > 0 && s.type !== 'straight')?.type ?? 'straight'

/**
 * Makes every workout that can be made: week 1 from the plan, and each later one once the same day a week
 * earlier is finished. Later weeks follow what was in that workout, so adds, swaps and order carry forward.
 * Workouts nobody has touched are rebuilt, so they always reflect the latest numbers.
 */
export async function syncWorkouts(mesoId: string): Promise<void> {
  const map = await getExercises()
  const { unit } = await getSettings()
  await db.transaction('rw', db.workouts, db.mesos, async () => {
    const meso = await db.mesos.get(mesoId)
    if (meso?.status !== 'active') return
    const have = new Map((await db.workouts.where({ mesoId }).toArray()).map((w) => [`${w.week}.${w.day}`, w]))
    for (let day = 0; day < meso.days.length; day++) {
      const plan = meso.days[day]!
      for (let week = 1; week <= meso.weeks; week++) {
        const prev = have.get(`${week - 1}.${day}`)
        const old = have.get(`${week}.${day}`)
        if (week > 1 && (!prev || prev.status === 'open')) break
        if (old && (old.status !== 'open' || isTouched(old))) continue
        const entries: Entry[] = []
        if (prev) {
          const rir = targetRir(prev.week, meso.weeks, meso.deload)
          for (const e of prev.entries) {
            const id = e.revertTo ?? e.exerciseId
            const planned = plan.slots.find((s) => s.exerciseId === id)?.sets ?? e.sets.length
            const same = id === e.exerciseId && prev.status === 'done' ? { entry: e, rir, at: 0 } : undefined
            entries.push(await buildEntry({ exerciseId: id, setType: typeOf(e), sets: planned }, meso, week, map, unit, same))
          }
        } else for (const slot of plan.slots) entries.push(await buildEntry(slot, meso, week, map, unit))
        const w: Workout = { id: old?.id ?? newId(), mesoId, week, day, name: plan.name, status: 'open', entries }
        await db.workouts.put(w)
        have.set(`${week}.${day}`, w)
      }
    }
  })
}

export const updateWorkout = (id: string, fn: (w: Workout) => Workout) =>
  db.transaction('rw', db.workouts, async () => { const w = await db.workouts.get(id); if (w) await db.workouts.put(fn(w)) })

/** Returns true when that was the last workout and the meso is now complete. */
export async function closeWorkout(id: string, status: 'done' | 'skipped'): Promise<boolean> {
  await updateWorkout(id, (w) => ({
    ...w, status, finishedAt: Date.now(),
    entries: w.entries.map((e) => ({ ...e, sets: e.sets.map((s) => (s.status === 'todo' ? { ...s, status: 'skipped' } : s)) })),
  }))
  const w = await db.workouts.get(id)
  if (!w) return false
  await syncWorkouts(w.mesoId)
  const meso = await db.mesos.get(w.mesoId)
  if (meso?.status !== 'active') return false
  const all = await db.workouts.where({ mesoId: w.mesoId }).toArray()
  const closed = all.filter((x) => x.status !== 'open' && x.week <= meso.weeks).length
  if (closed < meso.weeks * meso.days.length) return false
  await endMeso(meso.id)
  return true
}
export const reopenWorkout = (id: string) => updateWorkout(id, (w) => ({
  ...w, status: 'open', finishedAt: undefined,
  entries: w.entries.map((e) => ({ ...e, sets: e.sets.map((s) => (s.status === 'skipped' ? { ...s, status: 'todo' } : s)) })),
}))

export const endMeso = async (id: string) => {
  await db.transaction('rw', db.mesos, db.workouts, async () => {
    const done = (await db.workouts.where({ mesoId: id }).toArray())
    // Workouts nobody started are only plans; drop them so the record shows what happened.
    await db.workouts.bulkDelete(done.filter((w) => w.status === 'open' && !isTouched(w)).map((w) => w.id))
    await db.mesos.update(id, { status: 'done', finishedAt: Date.now() })
  })
}

export async function startMeso(id: string, patch: Pick<Meso, 'name' | 'weeks' | 'deload'>): Promise<void> {
  for (const m of await db.mesos.where({ status: 'active' }).toArray()) await endMeso(m.id)
  await db.mesos.update(id, { ...patch, status: 'active', startedAt: Date.now() })
  await syncWorkouts(id)
}

export async function setWeeks(meso: Meso, weeks: number): Promise<boolean> {
  const all = await db.workouts.where({ mesoId: meso.id }).toArray()
  const used = Math.max(0, ...all.filter((w) => w.status !== 'open' || isTouched(w)).map((w) => w.week))
  if (weeks < Math.max(used, 2) || weeks > 12) return false
  await db.workouts.bulkDelete(all.filter((w) => w.week > weeks).map((w) => w.id))
  await db.mesos.update(meso.id, { weeks })
  await syncWorkouts(meso.id)
  return true
}

export const newSlot = (exerciseId: string, setType: SetType = 'straight', sets = 3): PlanSlot => ({ id: newId(), exerciseId, setType, sets })
const copyDays = (days: PlanDay[]): PlanDay[] => days.map((d) => ({ ...d, id: newId(), slots: d.slots.map((s) => ({ ...s, id: newId() })) }))

export async function createDraft(from?: { name: string; weeks: number; deload: boolean; days: PlanDay[]; priorities?: Meso['priorities'] }): Promise<string> {
  const id = newId()
  await db.mesos.add({
    id, status: 'draft', createdAt: Date.now(), name: from?.name ?? '', weeks: from?.weeks ?? 5, deload: from?.deload ?? true, priorities: from?.priorities ?? {},
    days: from ? copyDays(from.days) : [1, 2, 4, 5].map((weekday, i) => ({ id: newId(), name: `Day ${i + 1}`, weekday, slots: [] })),
  })
  return id
}

/** Copies a meso as it was trained in one week, so swaps and set counts are kept. */
export async function copyMeso(meso: Meso, week?: number): Promise<string> {
  const ws = week ? await db.workouts.where({ mesoId: meso.id }).filter((w) => w.week === week).toArray() : []
  const days = meso.days.map((d, i) => {
    const w = ws.find((x) => x.day === i)
    return w ? { ...d, slots: w.entries.map((e) => newSlot(e.revertTo ?? e.exerciseId, typeOf(e), Math.max(1, e.sets.length))) } : d
  })
  return createDraft({ ...meso, name: `${meso.name} (copy)`, days })
}
export const saveTemplate = (m: Pick<Meso, 'name' | 'weeks' | 'deload' | 'days'>) =>
  db.templates.add({ id: newId(), name: m.name || 'Untitled', weeks: m.weeks, deload: m.deload, days: copyDays(m.days), createdAt: Date.now() })
export const deleteMeso = (id: string) => db.transaction('rw', db.mesos, db.workouts, async () => { await db.workouts.where({ mesoId: id }).delete(); await db.mesos.delete(id) })

export async function addEntries(workoutId: string, exerciseIds: string[]) { await withEntries(workoutId, exerciseIds, (w, es) => ({ ...w, entries: [...w.entries, ...es] })) }
export async function swapEntry(workoutId: string, entryId: string, exerciseId: string, todayOnly: boolean) {
  await withEntries(workoutId, [exerciseId], (w, [fresh]) => ({
    ...w, entries: w.entries.map((e) => (e.id === entryId && fresh ? { ...fresh, id: e.id, ...(todayOnly ? { revertTo: e.revertTo ?? e.exerciseId } : {}) } : e)),
  }), entryId)
}
async function withEntries(workoutId: string, ids: string[], fn: (w: Workout, es: Entry[]) => Workout, like?: string) {
  const w = await db.workouts.get(workoutId)
  const meso = w && (await db.mesos.get(w.mesoId))
  if (!w || !meso) return
  const map = await getExercises()
  const { unit } = await getSettings()
  const old = w.entries.find((e) => e.id === like)
  const es: Entry[] = []
  for (const id of ids) es.push(await buildEntry({ exerciseId: id, setType: old ? typeOf(old) : 'straight', sets: old?.sets.length ?? 3 }, meso, w.week, map, unit))
  await updateWorkout(workoutId, (x) => fn(x, es))
}

export const saveExercise = (e: Exercise) => db.exercises.put(e)
/** Refuses while anything still points at it. */
export async function deleteExercise(id: string): Promise<boolean> {
  const inPlan = (days: PlanDay[]) => days.some((d) => d.slots.some((s) => s.exerciseId === id))
  const used = (await db.workouts.filter((w) => w.entries.some((e) => e.exerciseId === id || e.revertTo === id)).count())
    + (await db.mesos.filter((m) => inPlan(m.days)).count()) + (await db.templates.filter((t) => inPlan(t.days)).count())
  if (used) return false
  await db.exercises.delete(id)
  return true
}
