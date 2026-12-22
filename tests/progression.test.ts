import { describe, expect, it } from 'vitest'
import { incrementFor, isDeload, prescribe, targetRir, type PrescribeInput, type Prescription } from '../src/domain/progression'
import type { Equipment, Exercise, Feedback, Priority, SetRow, SetType } from '../src/domain/types'

const ex = (equipment: Equipment = 'barbell', increment?: number): Exercise =>
  ({ id: 'e', name: 'Row', muscle: 'back', equipment, custom: false, ...(increment === undefined ? {} : { increment }) })

const done = (weight: number | null, reps: number | null, o: Partial<SetRow> = {}): SetRow =>
  ({ id: 's', type: 'straight', targetWeight: weight, targetReps: reps, weight, reps, status: 'done', ...o })

type Over = Partial<Omit<PrescribeInput, 'last'>> & { feedback?: Feedback; rir?: number | null }
/** Default: week 3 of 6 with a deload, so 2 reps in reserve both this week and last. */
const run = (sets: SetRow[] | null, { feedback = {}, rir = 2, ...o }: Over = {}): Prescription =>
  prescribe({
    exercise: ex(), plannedSets: 3, setType: 'straight', week: 3, weeks: 6, deload: true, priority: 'grow', unit: 'lb',
    ...(sets ? { last: { sets, feedback, rir } } : {}), ...o,
  })
const shape = (p: Prescription) => p.sets.map((s) => [s.weight, s.reps])
const three = (w: number | null, r: number | null, o: Partial<SetRow> = {}) => [done(w, r, o), done(w, r, o), done(w, r, o)]

describe('targetRir and isDeload', () => {
  it.each([
    [6, true, [3, 2, 2, 1, 0, null]], [5, false, [3, 2, 2, 1, 0]], [5, true, [3, 2, 1, 0, null]],
    [4, false, [3, 2, 1, 0]], [3, true, [1, 0, null]], [2, true, [3, null]], [1, false, [3]],
  ])('%i weeks, deload %s', (weeks, deload, want) => {
    expect(want.map((_, i) => targetRir(i + 1, weeks, deload))).toEqual(want)
  })
  it.each([[6, 6, true, true], [5, 6, true, false], [6, 6, false, false]])('week %i of %i', (w, n, d, want) => {
    expect(isDeload(w, n, d)).toBe(want)
  })
})

it.each([
  ['barbell', 'lb', undefined, 5], ['barbell', 'kg', undefined, 2.5], ['dumbbell', 'kg', undefined, 2],
  ['machine', 'lb', 10, 10], ['cable', 'lb', 0, 5], ['cable', 'lb', NaN, 5],
] as const)('increment for %s in %s with own %s is %s', (e, unit, own, want) => {
  expect(incrementFor(ex(e, own), unit)).toBe(want)
})

describe('no usable history', () => {
  it.each([
    ['nothing', null], ['all skipped', three(100, 10, { status: 'skipped' })],
    ['untouched', three(100, 10, { status: 'todo' })], ['done without reps', three(100, null)], ['zero reps', three(100, 0)],
  ])('%s', (_, sets) => {
    const p = run(sets)
    expect(shape(p)).toEqual([[null, null], [null, null], [null, null]])
    expect(p.reason).toBe('Pick a weight you can do for about 8 to 20 reps, with 2 reps in reserve.')
  })
})

describe('weight and reps', () => {
  it.each<[string, SetRow[], Over, number | null, number]>([
    ['small jump adds weight, keeps reps', three(200, 10), {}, 205, 10],
    ['closer to failure is not counted twice', three(200, 10), { week: 2, rir: 3 }, 205, 10],
    ['5% jump trades a rep', three(100, 10), {}, 105, 9],
    ['jump that would leave too few reps adds a rep', three(100, 8), {}, 100, 9],
    ['very coarse jump waits', three(20, 12), { exercise: ex('dumbbell') }, 20, 13],
    ['very coarse jump arrives eventually', three(20, 22), { exercise: ex('dumbbell') }, 25, 12],
    ['heavy lifts move by about 2.5%', three(500, 8), {}, 510, 8],
    ['uses what was done, not the target', three(130, 8, { targetWeight: 115, targetReps: 8 }), {}, 135, 8],
    ['small miss keeps the weight', three(200, 9, { targetReps: 10 }), {}, 200, 10],
    ['clear miss holds', three(200, 8, { targetReps: 10 }), {}, 200, 8],
    ['big miss reduces', three(200, 6, { targetReps: 10 }), {}, 190, 8],
    ['chosen lighter weight is the new base', three(180, 10, { targetWeight: 200 }), {}, 185, 10],
    ['some joint pain blocks load', three(200, 10), { feedback: { joints: 2 } }, 200, 11],
    ['bad joint pain reduces load', three(200, 10), { feedback: { joints: 3 } }, 180, 10],
    ['very low reps lighten', three(200, 2), {}, 190, 5],
    ['odd offsets are kept', three(202, 10), {}, 207, 10],
    ['fractional kg', three(82.5, 10), { unit: 'kg', exercise: ex('barbell', 1.25) }, 83.75, 10],
    ['bodyweight adds reps', three(50, 12), { exercise: ex('bodyweight') }, null, 13],
    ['bodyweight past the cap holds', three(null, 35), { exercise: ex('bodyweight') }, null, 35],
    ['low bodyweight reps climb one at a time', three(null, 3), { exercise: ex('bodyweight') }, null, 4],
    ['help is never raised without limit', three(118, 10), { exercise: ex('assisted'), feedback: { joints: 3 } }, 118, 8],
    ['bodyweight joint pain cuts reps', three(null, 20), { exercise: ex('bodyweight'), feedback: { joints: 3 } }, null, 16],
    ['assisted lowers help', three(50, 10), { exercise: ex('assisted') }, 45, 9],
    ['assisted joint pain adds help', three(50, 10), { exercise: ex('assisted'), feedback: { joints: 3 } }, 60, 10],
    ['assisted at zero adds reps', three(0, 10), { exercise: ex('assisted') }, 0, 11],
    ['weighted judges the body too', three(25, 10), { exercise: ex('weighted') }, 30, 10],
    ['zero weight', three(0, 10), {}, 0, 11],
    ['no weight', three(null, 10), {}, null, 11],
    ['cap at 30', three(200, 40), { feedback: { joints: 2 } }, 200, 30],
  ])('%s', (_, sets, o, weight, reps) => {
    expect(shape(run(sets, o))[0]).toEqual([weight, reps])
  })

  it('works per set and keeps different weights', () => {
    expect(shape(run([done(200, 12), done(200, 10), done(180, 11)]))).toEqual([[205, 12], [205, 10], [185, 11]])
  })
  it('borrows a missing weight', () => {
    expect(shape(run([done(200, 10), done(null, 10)])).map((s) => s[0])).toEqual([205, 205])
  })
  it('credits a much heavier weight than planned', () => {
    expect(run(three(130, 8, { targetWeight: 100, targetReps: 12 })).reason).not.toMatch(/short/)
  })
})

describe('set count', () => {
  const easy: Feedback = { workload: 0, pump: 1, soreness: 0, joints: 0 }
  it.each<[string, Feedback, Priority, number]>([
    ['recovered and easy', easy, 'grow', 4], ['maintain never adds', easy, 'maintain', 3],
    ['about right', { workload: 1, pump: 2, soreness: 1 }, 'grow', 3],
    ['about right, emphasized', { workload: 1, pump: 2, soreness: 1 }, 'emphasize', 4],
    ['recovery unknown', { workload: 0 }, 'grow', 3], ['recovery unknown, emphasized', { workload: 0 }, 'emphasize', 4],
    ['healed just in time', { ...easy, soreness: 2 }, 'emphasize', 3], ['at the limit', { ...easy, workload: 2 }, 'emphasize', 3],
    ['some joint pain', { ...easy, joints: 2 }, 'emphasize', 3], ['too much', { workload: 3 }, 'emphasize', 2],
    ['still sore', { ...easy, soreness: 3 }, 'emphasize', 2], ['joint pain', { ...easy, joints: 3 }, 'maintain', 2],
    ['no answers', {}, 'emphasize', 3],
  ])('%s', (_, feedback, priority, want) => {
    expect(run(three(200, 10), { feedback, priority }).sets).toHaveLength(want)
  })
  it.each<[string, SetRow[], Over, number]>([
    ['max 8', Array.from({ length: 8 }, () => done(200, 10)), { feedback: easy }, 8],
    ['min 1', [done(200, 10)], { feedback: { workload: 3 } }, 1],
    ['skipped sets drop off', [done(200, 10), done(200, 10), done(200, 10, { status: 'skipped' })], {}, 2],
    ['untouched rows stay without feedback', [done(200, 10), done(200, 10, { status: 'todo' })], {}, 2],
    ['untouched rows go with feedback', [done(200, 10), done(200, 10, { status: 'todo' })], { feedback: { pump: 2 } }, 1],
    ['later soreness wins', three(200, 10), { feedback: easy, soreness: 3 }, 2],
    ['no added set after a miss', three(200, 7, { targetReps: 10 }), { feedback: easy }, 3],
  ])('%s', (_, sets, o, want) => expect(run(sets, o).sets).toHaveLength(want))
  it('says nothing about sets when the limit stops a change', () => {
    expect(run([done(200, 10)], { feedback: { workload: 3 } }).reason).not.toMatch(/set/)
  })
})

describe('deload and restart', () => {
  it('halves sets and reps and goes lighter', () => {
    expect(shape(run(Array.from({ length: 4 }, () => done(200, 12)), { week: 6, rir: 0 }))).toEqual([[180, 6], [180, 6]])
  })
  it('gives assisted lifts more help and keeps tiny weights positive', () => {
    expect(run([done(50, 10)], { week: 6, exercise: ex('assisted') }).sets[0]?.weight).toBe(60)
    expect(run([done(5, 10)], { week: 6 }).sets[0]?.weight).toBe(5)
  })
  it('starts a new meso at planned sets with reps held back', () => {
    const p = run(three(200, 12), { week: 1, rir: 0, plannedSets: 2, feedback: { workload: 0, soreness: 0 } })
    expect(shape(p)).toEqual([[200, 9], [200, 9]])
    expect(p.reason).toContain('3 reps in reserve')
  })
  it('starts lighter when reps would get low', () => expect(shape(run(three(115, 8), { week: 1, rir: 0 }))[0]).toEqual([105, 9]))
})

describe('rest-pause', () => {
  const rows = (type: SetType) => [done(130, 15), done(130, 5, { type }), done(130, 4, { type })]
  it.each<SetType>(['straight', 'myorep', 'myorep-match'])('%s row types, with and without history', (t) => {
    for (const p of [run(null, { setType: t }), run(rows(t), { setType: t })]) expect(p.sets.map((s) => s.type)).toEqual(['straight', t, t])
  })
  it('keeps mini sets modest', () => expect(shape(run(rows('myorep'), { setType: 'myorep' }))).toEqual([[135, 14], [135, 5], [135, 4]]))
  it('matches the first set', () => expect(shape(run(rows('myorep-match'), { setType: 'myorep-match' }))).toEqual([[135, 14], [135, 14], [135, 14]]))
  it('does not read mini sets as straight sets', () => {
    expect(run(rows('myorep')).sets.map((s) => s.reps)).toEqual([14, 13, 12])
  })
})

it.each<[string, SetRow[], Over, string]>([
  ['load', three(200, 10), {}, 'Up 5 lb because you hit every target last week.'],
  ['assisted', three(50, 10), { exercise: ex('assisted') }, '5 lb less help because you hit every target last week.'],
  ['rep', three(100, 8), {}, 'Same weight, 1 more rep than last week.'],
  ['bodyweight', three(null, 8), { week: 4, rir: 3, exercise: ex('bodyweight') }, '2 more reps than last week.'],
  ['joints', three(200, 10), { feedback: { joints: 3 } }, 'Down 20 lb because your joints hurt a lot last week, with one less set.'],
  ['hold', three(200, 8, { targetReps: 10 }), {}, 'Holding steady because last week fell short of target.'],
])('reason: %s', (_, sets, o, want) => expect(run(sets, o).reason).toBe(want))

describe('simulation over four mesos', () => {
  const answers: Feedback[] = [{ workload: 0, pump: 1, soreness: 0 }, { workload: 1, pump: 2, soreness: 1 }, { workload: 3, soreness: 3 }, {}]
  const cases = (['barbell', 'dumbbell', 'bodyweight', 'weighted', 'assisted'] as Equipment[]).flatMap((e) =>
    (['straight', 'myorep', 'myorep-match'] as SetType[]).flatMap((t) => [0, 3, -4].map((miss) => [e, t, miss] as const)))

  it.each(cases)('%s %s, reps off target by %i', (equipment, setType, miss) => {
    const start = equipment === 'bodyweight' ? null : 60
    let last: PrescribeInput['last']
    for (let meso = 0; meso < 4; meso++) for (let week = 1; week <= 6; week++) {
      const p = prescribe({ exercise: ex(equipment), plannedSets: 3, setType, week, weeks: 6, deload: true, priority: 'emphasize', unit: 'lb', ...(last ? { last } : {}) })
      const before = last?.sets.length ?? 3
      expect(p.sets.length).toBeGreaterThanOrEqual(1)
      expect(p.sets.length).toBeLessThanOrEqual(8)
      if (week > 1 && week < 6) expect(Math.abs(p.sets.length - before)).toBeLessThanOrEqual(1)
      expect(p.reason).toMatch(/^[A-Z0-9][^.]*(\d\.\d+[^.]*)?\.$/)
      for (const s of p.sets) {
        if (last) expect(Number.isInteger(s.reps)).toBe(true)
        expect(s.reps ?? 10).toBeGreaterThanOrEqual(1)
        expect(s.reps ?? 10).toBeLessThanOrEqual(equipment === 'bodyweight' ? Math.max(30, last?.sets[0]?.reps ?? 0) : 30)
        if (equipment === 'bodyweight') expect(s.weight).toBeNull()
        else if (last) {
          expect(Number.isFinite(s.weight)).toBe(true)
          expect(s.weight).toBeGreaterThanOrEqual(0)
          const was = last.sets[0]?.weight ?? 0
          expect(Math.abs((s.weight ?? 0) - was)).toBeLessThanOrEqual(Math.max(25, was * 0.25))
          // Hitting targets exactly must not run away: 60 to 100 lb over 20 hard weeks at the very most.
          if (miss === 0) expect(s.weight).toBeLessThanOrEqual(100)
        }
      }
      if (week < 6) last = {
        rir: targetRir(week, 6, true), feedback: answers[(week + meso) % 4] ?? {},
        sets: p.sets.map((s) => done(s.weight ?? start, Math.max(1, (s.reps ?? 10) - (s.reps ? miss : 0)), { type: s.type, targetWeight: s.weight, targetReps: s.reps })),
      }
    }
  })
})
