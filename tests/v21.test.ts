import { describe, expect, it } from 'vitest'
import type { Entry, Exercise, SetRow, SetType, Workout } from '../src/domain/types'
import { applyIntents, logSet, setTypeFor } from '../src/domain/session'
import { barFor, loadsOneEnd, platesFor, totalOf } from '../src/domain/plates'
import { standing } from '../src/domain/progress'
import { recap } from '../src/domain/recap'
import { parse } from '../src/voice/parse'

const names = ['Ab Wheel Rollout', 'Prone Row', 'Barbell Hip Thrust', 'Lat Pulldown']
const ex = (id: string, equipment: Exercise['equipment'], more: Partial<Exercise> = {}): Exercise => ({ id, name: id, muscle: 'back', equipment, custom: false, ...more })
const all: Record<string, Exercise> = { bar: ex('bar', 'barbell'), wheel: ex('wheel', 'bodyweight'), press: ex('press', 'machine'), dip: ex('dip', 'assisted') }
const get = (id: string) => all[id]!
const row = (id: string, type: SetType = 'straight', more: Partial<SetRow> = {}): SetRow => ({ id, type, status: 'todo', targetWeight: 100, targetReps: 10, weight: null, reps: null, ...more })
const entry = (exerciseId: string, sets: SetRow[], last?: Entry['last']): Entry => ({ id: exerciseId, exerciseId, sets, feedback: {}, last })
const workout = (...entries: Entry[]): Workout => ({ id: 'w', mesoId: 'm', week: 2, day: 0, name: 'Pull', status: 'open', entries })
const say = (w: Workout, text: string) => applyIntents(w, null, parse(text, { exerciseNames: Object.keys(all), unit: 'lb' }), get, 'lb')

describe('looser voice', () => {
  const log = (o: object) => ({ kind: 'log', ...o })
  const wheel = { kind: 'goto', exercise: 'Ab Wheel Rollout' }
  it.each([
    ['i weigh 160 pounds and did 8 reps of the ab wheel', [{ kind: 'bodyweight', weight: 160 }, wheel, log({ reps: 8 })]],
    ['I weigh 180 pounds', [{ kind: 'bodyweight', weight: 180 }]],
    ['8 reps on ab wheel', [wheel, log({ reps: 8 })]],
    ['ab wheel 8 reps', [wheel, log({ reps: 8 })]],
    ['I did 8 on the ab wheel', [wheel, log({ reps: 8 })]],
    ['hip thrust I did 225 for 9', [{ kind: 'goto', exercise: 'Barbell Hip Thrust' }, log({ weight: 225, reps: 9 })]],
    ['managed 8 reps with 130', [log({ weight: 130, reps: 8 })]],
    ['I put 130 on and did 8', [log({ weight: 130, reps: 8 })]],
    ['I used 130 pounds and I was able to get 8 reps', [log({ weight: 130, reps: 8 })]],
    ['weight was 130 reps were 8', [log({ weight: 130, reps: 8 })]],
    ['i did 2 45 pound plates on each side for 8', [log({ weight: 180, reps: 8, perSide: true })]],
    ['two forty five pound plates on each side', [log({ weight: 180, perSide: true })]],
    ['two 45s and a 10 per side for 10 reps', [log({ weight: 200, reps: 10, perSide: true })]],
    ['8 reps with the bar and 2 45 plates on each side', [log({ weight: 180, reps: 8, perSide: true })]],
    ['50 on each side for 12', [log({ weight: 50, reps: 12 })]],
    ['I weighed 180 yesterday', []],
  ])('%s', (text, want) => expect(parse(text, { exerciseNames: names, unit: 'lb' })).toEqual(want))
  it('counts a plate as 20 in kilos', () => expect(parse('two plates a side for 8', { exerciseNames: names, unit: 'kg' })).toEqual([log({ weight: 80, reps: 8, perSide: true })]))
  it('adds the bar where there is one', () => {
    expect(say(workout(entry('bar', [row('a')])), '2 45 plates on each side for 8').reply).toContain('logged 225 for 8')
    expect(say(workout(entry('press', [row('a')])), '2 45 plates on each side for 8').reply).toContain('logged 180 for 8')
  })
  it('keeps bodyweight on the workout', () => {
    const r = say(workout(entry('wheel', [row('a', 'straight', { targetWeight: null })])), 'I weigh 160 pounds and did 8 reps of the wheel')
    expect(r.workout.bodyweight).toBe(160)
    expect(r.workout.entries[0]!.sets[0]).toMatchObject({ status: 'done', weight: null, reps: 8 })
  })
})

describe('myorep match', () => {
  const start = workout(entry('press', [row('a'), row('b', 'myorep-match'), row('c', 'myorep-match')]))
  const shown = (w: Workout) => w.entries[0]!.sets.map((s) => [s.weight, s.reps])
  it('fills the match sets from the first set, even at the suggested weight', () => {
    expect(shown(logSet(start, 'press', 'a', { weight: 100, reps: 13 }))).toEqual([[100, 13], [100, 13], [100, 13]])
  })
  it('follows a correction to the first set, but leaves logged sets alone', () => {
    let w = logSet(start, 'press', 'a', { weight: 100, reps: 13 })
    w = logSet(w, 'press', 'b', { weight: 100, reps: 11 })
    expect(shown(w)[2]).toEqual([100, 13])
    expect(shown(logSet(w, 'press', 'a', { weight: 110, reps: 12 }))).toEqual([[110, 12], [100, 11], [110, 12]])
  })
  it('keeps the reps to match when the weight changes partway', () => {
    const w = logSet(logSet(start, 'press', 'a', { weight: 100, reps: 13 }), 'press', 'b', { weight: 90, reps: 9 })
    expect(shown(w)[2]).toEqual([90, 13])
  })
  it('fills in when the type is switched after the first set', () => {
    const w = logSet(workout(entry('press', [row('a'), row('b')])), 'press', 'a', { weight: 100, reps: 12 })
    expect(shown(setTypeFor(w, 'press', 'myorep-match'))[1]).toEqual([100, 12])
  })
})

describe('plates', () => {
  it('adds up and takes apart', () => {
    expect(totalOf([45, 45], 45)).toBe(225)
    expect(platesFor(225, 45, 'lb')).toEqual([45, 45])
    expect(platesFor(142.5, 20, 'kg')).toEqual([25, 25, 10, 1.25])
    expect(platesFor(227, 45, 'lb')).toBeNull()
    expect(platesFor(20, 45, 'lb')).toBeNull()
  })
})

describe('special bars', () => {
  const bar = (name: string, more: Partial<Exercise> = {}) => ex('x', 'barbell', { name, ...more })
  it('starts from a typical weight and keeps what the user set', () => {
    expect(['Deadlift', 'EZ Bar Preacher Curl', 'Deadlift (Trap Bar)', 'Barbell Squat (Safety Bar)'].map((n) => barFor(bar(n), 'lb'))).toEqual([45, 25, 55, 65])
    expect(barFor(bar('EZ Bar Preacher Curl', { bar: 15 }), 'lb')).toBe(15)
  })
  it('counts a landmine or T-bar once, not twice', () => {
    expect([loadsOneEnd(bar('Landmine Row (Close Grip)')), loadsOneEnd(ex('t', 'machine', { name: 'T-Bar Row' })), loadsOneEnd(bar('Deadlift')), loadsOneEnd(bar('Landmine Row', { oneEnd: false }))]).toEqual([true, true, false, false])
    expect(totalOf([45, 45], 45, 1)).toBe(135)
    expect(platesFor(135, 45, 'lb', 1)).toEqual([45, 45])
  })
})

describe('recap', () => {
  const did = (id: string, weight: number | null, reps: number, doneAt = 0) => row(id, 'straight', { status: 'done', weight, reps, doneAt })
  it('compares with last time and never overstates', () => {
    const r = recap(workout(entry('bar', [did('a', 100, 10, 1), did('b', 100, 9, 40 * 6e4)], [{ weight: 95, reps: 10 }]), entry('dip', [did('c', 40, 8, 30 * 6e4)], [{ weight: 30, reps: 8 }]), entry('press', [row('d', 'straight', { status: 'skipped' })])), get)
    expect(r).toMatchObject({ sets: 3, reps: 27, volume: 1900, minutes: 40, up: 1, line: '1 lift is up on last time.' })
    expect(r.lifts.map((l) => l.change)).toEqual(['Heavier', 'Down'])
  })
  it('says so when there is nothing to compare', () => {
    expect(recap(workout(entry('wheel', [did('a', null, 8)])), get)).toMatchObject({ volume: null, minutes: null, line: 'Good start. These are the numbers to beat.' })
  })
  it('does not call a deload a step back', () => {
    const r = recap({ ...workout(entry('bar', [did('a', 90, 5)], [{ weight: 100, reps: 10 }])), deload: true }, get)
    expect(r.lifts[0]!.change).toBeNull()
    expect(r.line).toContain('on purpose')
  })
})

describe('standing', () => {
  const at = (week: number, weight: number | null, reps: number, more: Partial<Workout> = {}, id = 'bar'): Workout =>
    ({ ...workout(entry(id, [row(`s${week}`, 'straight', { status: 'done', weight, reps, doneAt: (more.mesoId ? 0 : 1000) + week })])), id: `w${week}${more.mesoId ?? ''}`, week, status: 'done', ...more })
  const line = (list: Workout[], id = 'bar') => standing(list, all[id]!, 'm', 'lb')
  it('needs two sessions', () => { expect(line([])).toBeNull(); expect(line([at(1, 100, 10)])).toBeNull() })
  it('counts from the first week of this meso', () => {
    expect(line([at(1, 100, 10), at(2, 105, 10), at(3, 112, 10)])).toBe('Your best yet, up 12% since week 1')
    expect(line([at(2, 100, 10), at(3, 110, 10)])).toBe('Your best yet, up 10% since week 2')
  })
  it('counts from last time when the meso just started', () => expect(line([at(4, 100, 10, { mesoId: 'old' }), at(1, 105, 10)])).toBe('Your best yet, up 5% since last time'))
  it('is only a best when it beats every meso', () => expect(line([at(4, 130, 10, { mesoId: 'old' }), at(1, 100, 10), at(2, 110, 10)])).toBe('Up 10% since week 1. Best so far: 130 × 10'))
  it('never points out a dip', () => expect(line([at(1, 110, 10), at(2, 100, 10)])).toBe('Best so far: 110 × 10'))
  it('stays honest when level or tiny', () => {
    expect(line([at(1, 100, 10), at(2, 100, 10)])).toBe('Level with week 1. Best so far: 100 × 10')
    expect(line([at(1, 1000, 10), at(2, 1001, 10)])).toBe('Your best yet, up a little since week 1')
  })
  it('skips deloads', () => expect(line([at(1, 100, 10), at(2, 110, 10), at(3, 90, 5, { deload: true })])).toBe('Your best yet, up 10% since week 1'))
  it('speaks reps and help for the other kinds', () => {
    expect(line([at(1, null, 8, {}, 'wheel'), at(2, null, 9, {}, 'wheel')], 'wheel')).toBe('Your best yet, up 1 rep since week 1')
    expect(line([at(1, 40, 8, {}, 'dip'), at(2, 25, 8, {}, 'dip')], 'dip')).toBe('Your best yet, 15 lb less help since week 1')
  })
})
