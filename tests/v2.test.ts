import { describe, expect, it } from 'vitest'
import { LIBRARY } from '../src/data/exercises'
import { PAPERS, VIDEOS, suggestVideos } from '../src/data/library'
import { bestSets, trend } from '../src/domain/progress'
import { dayNumber, isLate, schedule } from '../src/domain/schedule'
import type { Exercise, Meso, Workout } from '../src/domain/types'

const at = (d: string) => new Date(`${d}T18:00`).getTime()
const day = (d: string) => dayNumber(at(d))
// Mon Dec 28 2026. Trains Mon, Tue, Thu, Fri.
const meso = { id: 'm', weeks: 3, deload: false, startedAt: at('2026-12-28'), days: [1, 2, 4, 5].map((weekday, i) => ({ id: `${i}`, name: `Day ${i}`, weekday, slots: [] })) } as unknown as Meso
const done = (n: number, d: string) => ({ id: `w${n}`, week: Math.floor(n / 4) + 1, day: n % 4, status: 'done', finishedAt: at(d), entries: [] }) as unknown as Workout
const plan = (ws: Workout[], now: string) => schedule(meso, ws, at(now))

describe('schedule', () => {
  it('follows the plan when nothing is missed', () => {
    const s = plan([], '2026-12-28')
    expect(s.map((x) => x.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(s.slice(0, 5).map((x) => x.date)).toEqual(['2026-12-28', '2026-12-29', '2026-12-31', '2027-01-01', '2027-01-04'].map(day))
    expect(s.some(isLate)).toBe(false)
  })
  it('keeps the number of a missed workout, and a rest day takes up the delay', () => {
    const s = plan([done(0, '2026-12-28')], '2026-12-30')
    expect(s[1]).toMatchObject({ number: 2, planned: day('2026-12-29'), date: day('2026-12-30') })
    expect(isLate(s[1]!)).toBe(true)
    expect(s[2]!.date).toBe(day('2026-12-31'))
  })
  it('pushes the next one back a day when both would land together', () => {
    const s = plan([done(0, '2026-12-28')], '2026-12-31')
    expect([s[1]!.date, s[2]!.date, s[3]!.date, s[4]!.date]).toEqual(['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-04'].map(day))
  })
  it('goes back to the planned weekdays after a long break', () => {
    const s = plan([done(0, '2026-12-28'), done(1, '2027-01-19')], '2027-01-19')
    expect(isLate(s[1]!)).toBe(true)
    expect(s[2]!.date).toBe(day('2027-01-21'))
  })
  it('counts a session past midnight as the evening before', () => {
    expect(dayNumber(new Date('2026-12-29T00:40').getTime())).toBe(day('2026-12-28'))
  })
  it('is not late when a meso starts midweek or two workouts share a day', () => {
    const mid = schedule({ ...meso, startedAt: at('2026-12-30') }, [done(0, '2026-12-30')], at('2026-12-31'))
    expect(mid.some(isLate)).toBe(false)
    expect(plan([done(0, '2026-12-28'), done(1, '2026-12-28')], '2026-12-29').some(isLate)).toBe(false)
  })
})

const ex = (name: string) => LIBRARY.find((e) => e.name === name)!
describe('library', () => {
  it('has a video for every muscle, no repeats, and only the trusted channels', () => {
    for (const m of new Set(LIBRARY.map((e) => e.muscle))) expect(suggestVideos([LIBRARY.find((e) => e.muscle === m)!], {}, 's', 0).length, m).toBeGreaterThan(0)
    expect(new Set(VIDEOS.map((v) => v.id)).size).toBe(VIDEOS.length)
    for (const v of VIDEOS) { expect(['Jeff Nippard', 'RP, Dr. Mike Israetel', 'Sebastian Oreb']).toContain(v.by); expect(v.id).toMatch(/^[\w-]{11}$/); expect(v.minutes).toBeGreaterThan(3) }
    for (const v of VIDEOS) for (const l of v.lifts) expect(LIBRARY.some((e) => v.muscles.includes(e.muscle) && e.name.toLowerCase().includes(l)), `${v.title}: ${l}`).toBe(true)
    expect(new Set(PAPERS.map((p) => p.pmid)).size).toBe(PAPERS.length)
  })
  it('puts the lift first, then unwatched, and keeps the one just opened', () => {
    const lifts = [ex('Pulldown (Normal Grip)'), ex('Dumbbell Curl (Incline)')]
    const first = suggestVideos(lifts, {}, 'a', 1e12)[0]!
    expect(first.exercise.name).toBe('Pulldown (Normal Grip)')
    expect(suggestVideos(lifts, { [first.video.id]: 1e12 - 1000 }, 'a', 1e12)[0]!.video.id).toBe(first.video.id)
    expect(suggestVideos(lifts, { [first.video.id]: 1e12 - 864e5 }, 'a', 1e12)[0]!.video.id).not.toBe(first.video.id)
  })
})

describe('progress', () => {
  const w = (d: string, e: Exercise, sets: [number | null, number][], deload = false) => ({ deload, entries: [{ exerciseId: e.id, sets: sets.map(([weight, reps]) => ({ weight, reps, status: 'done', doneAt: at(d) })) }] }) as unknown as Workout
  it('takes the best set, in order, without deloads', () => {
    const e = ex('Prone Row')
    const p = bestSets([w('2027-01-04', e, [[120, 8], [120, 9]]), w('2026-12-28', e, [[115, 10], [100, 15]]), w('2027-01-11', e, [[60, 8]], true)], e)
    expect(p.map((x) => [x.weight, x.reps])).toEqual([[115, 10], [120, 9]])
    expect(trend(p, e)).toBe(1)
  })
  it('knows less help is better, and counts reps on bodyweight lifts', () => {
    const a = ex('Pullup (Assisted)'), b = ex('Pushup')
    expect(trend(bestSets([w('2026-12-28', a, [[60, 8]]), w('2027-01-04', a, [[50, 8], [70, 8]])], a), a)).toBe(1)
    expect(trend(bestSets([w('2026-12-28', b, [[null, 20]]), w('2027-01-04', b, [[null, 15]])], b), b)).toBe(-1)
  })
})
