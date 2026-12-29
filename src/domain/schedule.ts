import type { Meso, Workout } from './types'

const DAY = 864e5
/** Local calendar day as a whole number. A session that runs past midnight still belongs to the evening it started: days turn at 4 AM. */
export const dayNumber = (t: number) => { const d = new Date(t - 4 * 36e5); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY }
/** 0 = Sunday. Day 0 was a Thursday. */
export const weekdayOf = (day: number) => (((day + 4) % 7) + 7) % 7
const onOrAfter = (day: number, weekday: number) => day + ((weekday - weekdayOf(day) + 7) % 7)

export interface Slot {
  /** Counts through the whole meso from 1. A workout keeps its number whatever day it is done. */
  number: number
  week: number
  day: number
  /** The day the plan put it on. */
  planned: number
  /** The day it was done, or the day it is up next. */
  date: number
  closed: boolean
}

/**
 * Lays the workouts out in order. A late workout pushes the next one back only if they would land on the same day,
 * so a rest day absorbs the delay. After a week or more away the plan moves on by whole weeks and keeps its weekdays.
 */
export function schedule(meso: Meso, workouts: readonly Workout[], now: number): Slot[] {
  const today = dayNumber(now)
  const out: Slot[] = []
  let planned = dayNumber(meso.startedAt ?? now) - 1
  let last = planned
  for (let week = 1; week <= meso.weeks; week++) for (let day = 0; day < meso.days.length; day++) {
    const w = workouts.find((x) => x.week === week && x.day === day)
    const closed = !!w && w.status !== 'open'
    let plan = onOrAfter(planned + 1, meso.days[day]!.weekday)
    if (last + 1 - plan >= 7) while (plan <= last) plan += 7
    const loggedAt = closed ? Math.max(0, ...w.entries.flatMap((e) => e.sets.map((s) => s.doneAt ?? 0))) || w.finishedAt : undefined
    const date = loggedAt ? dayNumber(loggedAt) : Math.max(plan, last + 1, today)
    out.push({ number: out.length + 1, week, day, planned: plan, date, closed })
    // Much earlier than planned means the week started on another day, so plan on from there.
    planned = date < plan - 3 ? date : plan
    last = Math.max(last, date)
  }
  return out
}
export const isLate = (s: Slot) => s.date > s.planned
