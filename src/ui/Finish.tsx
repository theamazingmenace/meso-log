import { useLiveQuery } from 'dexie-react-hooks'
import { isUp, recap, type Lift } from '../domain/recap'
import { dayNumber, schedule, weekdayOf } from '../domain/schedule'
import { db, exerciseIn } from '../data/db'
import { REMINDERS } from '../data/library'
import { CAN_AUTO_BACKUP } from './backup'
import { DAYS, Icon, fmt, go, useExercises, useSettings } from './common'

/** Shown once a workout is finished: what it amounted to, what's next, one soft reminder. */
export function FinishView({ id }: { id: string }) {
  const map = useExercises()
  const { unit, lastBackupAt = 0, autoBackup } = useSettings()
  const data = useLiveQuery(async () => {
    const w = await db.workouts.get(id)
    const meso = w && await db.mesos.get(w.mesoId)
    return { w, meso, all: meso ? await db.workouts.where({ mesoId: meso.id }).toArray() : [] }
  }, [id])
  if (!data || !map) return null
  const { w, meso, all } = data
  if (!w || !meso) return <main><header className="top"><h1>Workout</h1></header><div className="empty"><p>That workout isn't here anymore.</p><button type="button" className="main" onClick={() => go('workout')}>Go to workout</button></div></main>
  const now = Date.now()
  const slots = schedule(meso, all, now)
  const at = slots.findIndex((s) => s.week === w.week && s.day === w.day)
  const next = meso.status === 'active' ? slots.find((s) => !s.closed) : undefined
  const nextName = next && (all.find((x) => x.week === next.week && x.day === next.day)?.name ?? meso.days[next.day]?.name)
  const away = next ? next.date - dayNumber(now) : 0
  const r = recap(w, (x) => exerciseIn(map, x))
  const tip = REMINDERS[Math.max(0, at) % REMINDERS.length]!
  const show = (l: Lift, b: Lift['best']) => (l.exercise.equipment === 'bodyweight' ? `${b.reps} reps` : `${l.exercise.equipment === 'weighted' ? '+' : ''}${fmt(b.weight)} × ${b.reps}`)
  const over = meso.status === 'done'
  return (
    <main className="finish">
      <header className="finishtop"><p>{over ? `${meso.name} is complete` : `${at + 1} of ${slots.length} done`}</p><h1>{r.line}</h1></header>
      <dl className="stats"><div><dd>{r.sets}</dd><dt>sets</dt></div>
        {r.volume ? <div><dd>{r.volume.toLocaleString()}</dd><dt>{unit} lifted</dt></div> : <div><dd>{r.reps}</dd><dt>reps</dt></div>}
        {r.minutes && <div><dd>{r.minutes}</dd><dt>minutes</dt></div>}</dl>
      {r.lifts.length > 0 && <section><h2>Best sets</h2><ul className="rows">{r.lifts.map((l, i) => <li key={i}><div className="row"><span className="grow"><b>{l.exercise.name}</b>{l.before && <small>Last time {show(l, l.before)}</small>}</span>
        <span className="best"><b className="num">{show(l, l.best)}</b>{l.change !== null && <small className={isUp(l.change) ? 'up' : ''}>{l.change}</small>}</span></div></li>)}</ul></section>}
      <section className="tip"><p><b>{tip.text}</b></p><p>{tip.proof}</p><a href={`https://pubmed.ncbi.nlm.nih.gov/${tip.pmid}/`} target="_blank" rel="noreferrer">Read the study</a></section>
      <div className="pad endcap">
        {next && <p className="nextup"><Icon name="calendar" /><span>Next: {next.number} of {slots.length}, {nextName}, {away <= 0 ? 'today' : away === 1 ? 'tomorrow' : DAYS[weekdayOf(next.date)]}</span></p>}
        {CAN_AUTO_BACKUP && autoBackup !== false && lastBackupAt >= (w.finishedAt ?? Infinity) && <p className="hint">A backup file went to your Downloads.</p>}
        {over ? <button type="button" className="main wide" onClick={() => go(`meso-${meso.id}`)}>See your meso</button> : <button type="button" className="main wide" onClick={() => go('workout')}>Done</button>}
      </div>
    </main>
  )
}
