import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { addEntries, closeWorkout, copyMeso, createDraft, newSlot, reopenWorkout, setWeeks, startMeso, swapEntry, updateWorkout } from '../src/data/actions'
import { LIBRARY } from '../src/data/exercises'
import { db, exportBackup, importBackup } from '../src/data/db'
import { applyIntents, logSet } from '../src/domain/session'
import { parse } from '../src/voice/parse'
import type { Workout } from '../src/domain/types'

const id = (name: string) => LIBRARY.find((e) => e.name === name)!.id
const byId = (x: string) => LIBRARY.find((e) => e.id === x)!
const names = ['Prone Row', 'Barbell Hip Thrust']

async function start(weeks = 4) {
  const draft = await createDraft({
    name: 'Test', weeks, deload: true,
    days: [{ id: 'a', name: 'Pull', weekday: 1, slots: [newSlot(id(names[0]!), 'myorep-match'), newSlot(id(names[1]!))] }],
  })
  await startMeso(draft, { name: 'Test', weeks, deload: true })
  return draft
}
const week = async (n: number) => (await db.workouts.toArray()).find((w) => w.week === n)
const logAll = async (w: Workout, weight: number, reps: number) => {
  for (const e of w.entries) for (const s of e.sets) await updateWorkout(w.id, (x) => logSet(x, e.id, s.id, { weight, reps }))
}
const say = (w: Workout, text: string, picked: string | null = null) => applyIntents(w, picked, parse(text, { exerciseNames: names, unit: 'lb' }), byId, 'lb')

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())) })

describe('a meso from start to finish', () => {
  it('builds each week from the last one and completes by itself', async () => {
    const meso = await start(4)
    expect(await db.workouts.count()).toBe(1)
    for (let n = 1; n <= 4; n++) {
      const w = (await week(n))!
      if (n > 1) expect(w.entries[0]!.sets[0]!.targetWeight).toBeGreaterThan(0)
      await logAll(w, w.entries[0]!.sets[0]!.targetWeight ?? 115, w.entries[0]!.sets[0]!.targetReps ?? 10)
      expect(await closeWorkout(w.id, 'done')).toBe(n === 4)
    }
    expect((await db.mesos.get(meso))!.status).toBe('done')
    expect(await db.workouts.count()).toBe(4)
  })

  it('leaves blank targets in week 1 of a first meso, then fills them in the next one', async () => {
    await start()
    const first = (await week(1))!
    expect(first.entries[0]!.sets.map((s) => s.targetWeight)).toEqual([null, null, null])
    await logAll(first, 115, 10)
    await closeWorkout(first.id, 'done')
    await db.mesos.toCollection().modify({ status: 'done' })
    const again = await start()
    const w = (await db.workouts.where({ mesoId: again }).first())!
    expect(w.entries[0]!.sets[0]!.targetWeight).toBeGreaterThan(0)
    expect(w.entries[0]!.last![0]).toEqual({ weight: 115, reps: 10 })
  })

  it('carries a swap forward, unless it was only for today', async () => {
    await start()
    const w = (await week(1))!
    await swapEntry(w.id, w.entries[0]!.id, id('Machine Pullover'), false)
    await swapEntry(w.id, w.entries[1]!.id, id('Leg Press'), true)
    await logAll((await week(1))!, 100, 10)
    await closeWorkout(w.id, 'done')
    expect((await week(2))!.entries.map((e) => byId(e.exerciseId).name)).toEqual(['Machine Pullover', 'Barbell Hip Thrust'])
  })

  it('uses earlier numbers after a skipped workout', async () => {
    await start()
    const w = (await week(1))!
    await logAll(w, 100, 10)
    await closeWorkout(w.id, 'done')
    await closeWorkout((await week(2))!.id, 'skipped')
    expect((await week(3))!.entries[0]!.last![0]!.weight).toBe(100)
  })

  it('rebuilds the next week when a finished workout is corrected', async () => {
    await start()
    const w = (await week(1))!
    await logAll(w, 100, 10)
    await closeWorkout(w.id, 'done')
    await reopenWorkout(w.id)
    await logAll((await week(1))!, 200, 10)
    await closeWorkout(w.id, 'done')
    expect((await week(2))!.entries[0]!.sets[0]!.targetWeight).toBeGreaterThanOrEqual(200)
    expect(await db.workouts.count()).toBe(2)
  })

  it('changes length but never drops logged weeks', async () => {
    const m = await start(4)
    await logAll((await week(1))!, 100, 10)
    await closeWorkout((await week(1))!.id, 'done')
    await logAll((await week(2))!, 100, 10)
    await closeWorkout((await week(2))!.id, 'done')
    await logAll((await week(3))!, 100, 10)
    const meso = (await db.mesos.get(m))!
    expect(await setWeeks(meso, 2)).toBe(false)
    expect(await setWeeks(meso, 6)).toBe(true)
  })

  it('copies a week as it was trained', async () => {
    const m = await start()
    const w = (await week(1))!
    await swapEntry(w.id, w.entries[0]!.id, id('Machine Pullover'), false)
    await logAll((await week(1))!, 100, 10)
    await closeWorkout(w.id, 'done')
    const copy = await db.mesos.get(await copyMeso((await db.mesos.get(m))!, 1))
    expect(copy!.days[0]!.slots.map((s) => [byId(s.exerciseId).name, s.setType])).toEqual([['Machine Pullover', 'myorep-match'], ['Barbell Hip Thrust', 'straight']])
  })
})

describe('things that went wrong in review', () => {
  it('keeps edits to a workout that has not been started when another day is finished', async () => {
    const draft = await createDraft({ name: 'Two', weeks: 4, deload: true, days: [
      { id: 'b', name: 'B', weekday: 0, slots: [newSlot(id('Leg Press'))] }, { id: 'a', name: 'A', weekday: 1, slots: [newSlot(id('Prone Row'))] }] })
    await startMeso(draft, { name: 'Two', weeks: 4, deload: true })
    const [mon, sun] = (await db.workouts.toArray()).sort((x, y) => x.day - y.day)
    expect([mon!.name, sun!.name]).toEqual(['A', 'B']) // Monday first
    await addEntries(sun!.id, [id('Pushup')])
    await logAll(mon!, 100, 10)
    await closeWorkout(mon!.id, 'done')
    expect((await db.workouts.get(sun!.id))!.entries).toHaveLength(2)
  })
  it('does not add to a workout that was finished in another tab', async () => {
    await start()
    const w = (await week(1))!
    await logAll(w, 100, 10)
    await closeWorkout(w.id, 'done')
    await addEntries(w.id, [id('Pushup')])
    expect((await db.workouts.get(w.id))!.entries).toHaveLength(2)
  })
  it('does not read normal rep drop-off as a miss', async () => {
    await start()
    const w = (await week(1))!
    const e = w.entries[1]!
    for (const [i, reps] of [12, 9, 6].entries()) await updateWorkout(w.id, (x) => logSet(x, e.id, e.sets[i]!.id, { weight: 100, reps }))
    await closeWorkout(w.id, 'done')
    const next = (await week(2))!.entries[1]!
    expect(next.sets[0]!.targetWeight).toBeGreaterThanOrEqual(100)
    expect(next.reason).not.toMatch(/short/)
  })
  it('follows a heavier match set the week after', async () => {
    await start()
    const w = (await week(1))!
    const e = w.entries[0]!
    for (const [i, [weight, reps]] of ([[115, 10], [130, 8], [130, 8]] as const).entries()) await updateWorkout(w.id, (x) => logSet(x, e.id, e.sets[i]!.id, { weight, reps }))
    await closeWorkout(w.id, 'done')
    expect((await week(2))!.entries[0]!.sets[0]!.targetWeight).toBeGreaterThanOrEqual(130)
  })
  it('completes when it is shortened to what is already done', async () => {
    const m = await start(5)
    for (let n = 1; n <= 4; n++) { await logAll((await week(n))!, 100, 10); await closeWorkout((await week(n))!.id, 'done') }
    expect(await setWeeks((await db.mesos.get(m))!, 4)).toBe(true)
    expect(await db.mesos.get(m)).toMatchObject({ status: 'done', deload: false })
  })
  it('moves past a picked exercise once its sets are gone', async () => {
    await start()
    const w = (await week(1))!
    const r = say(w, 'skip this exercise', w.entries[0]!.id)
    expect(say(r.workout, '200 for 10', w.entries[0]!.id).workout.entries[1]!.sets[0]!.status).toBe('done')
  })
  it('adds "one more set" to the exercise just finished', async () => {
    await start()
    let r = say((await week(1))!, '100 for 9')
    r = say(r.workout, '100 for 9', r.pickedId)
    r = say(r.workout, '100 for 9', r.pickedId)
    expect(r.pickedId).toBeNull()
    r = say(r.workout, 'one more set', r.pickedId)
    expect(r.workout.entries.map((e) => e.sets.length)).toEqual([4, 3])
  })
})

describe('talking to a workout', () => {
  it("follows the user's own example", async () => {
    await start()
    const w = (await week(1))!
    w.entries[0]!.last = [{ weight: 115, reps: 6 }]
    const a = say(w, "what's my first exercise")
    expect(a.reply).toBe("Prone row. You need to do 3 sets. Your last weight was 115 pounds for 6. You're set up for myorep match.")
    const b = say(a.workout, "okay I did 130 this time for 8 sets, but I'm only gonna do one more set", a.pickedId)
    expect(b.reply).toBe('Okay, logged 130 for 8. One more set.')
    expect(b.workout.entries[0]!.sets.map((s) => s.status)).toEqual(['done', 'todo', 'skipped'])
    const c = say(b.workout, 'same again', b.pickedId)
    expect(c.reply).toBe('Okay, logged 130 for 8. Next is barbell hip thrust.')
    expect(c.pickedId).toBeNull()
  })
  it('fixes, undoes, notes and pins', async () => {
    await start()
    let r = say((await week(1))!, '100 for 9')
    r = say(r.workout, 'make that 8', r.pickedId)
    expect(r.workout.entries[0]!.sets[0]).toMatchObject({ weight: 100, reps: 8 })
    r = say(r.workout, 'undo', r.pickedId)
    expect(r.workout.entries[0]!.sets[0]!.status).toBe('todo')
    r = say(r.workout, 'note elbows felt good', r.pickedId)
    expect(r.workout.entries[0]!.note).toBe('elbows felt good')
    expect(say(r.workout, 'always remember seat on 4').pins[0]!.text).toMatch(/seat on 4/)
  })
  it('changes nothing when it does not understand', async () => {
    await start()
    const w = (await week(1))!
    expect(say(w, 'I have 2 kids').workout).toEqual(w)
  })
  it('asks for a weight instead of logging a set without one', async () => {
    await start()
    const r = say((await week(1))!, 'got 8 reps')
    expect(r.workout.entries[0]!.sets[0]!.status).toBe('todo')
    expect(r.reply).toMatch(/^What weight/)
  })
})

it('restores a backup and refuses a wrong file without losing data', async () => {
  await start()
  const file = await exportBackup()
  await expect(importBackup('{"a":1}')).rejects.toThrow()
  expect(await db.mesos.count()).toBe(1)
  await db.mesos.clear()
  await importBackup(file)
  expect(await db.mesos.count()).toBe(1)
})
