import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Exercise } from '../domain/types'
import { bestSets, measuresFor, trend, valueOf, type Measure, type Point } from '../domain/progress'
import { db } from '../data/db'
import { Choice, IconButton, fmt, go, shortDate, useExercises, useSettings } from './common'

const setText = (p: Point) => (p.weight === null ? `${p.reps} reps` : `${fmt(p.weight)} × ${p.reps}`)
const NAMES: Record<Measure, string> = { weight: 'Top weight', max: 'Estimated max', reps: 'Most reps' }
const W = 360, H = 190, L = 40, R = 14, T = 14, B = 26

function ticks(lo: number, hi: number) {
  const raw = (hi - lo) / 3 || 1, mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw)!
  const from = Math.floor(lo / step) * step
  return Array.from({ length: Math.ceil((hi - from) / step - 1e-9) + 1 }, (_, i) => from + i * step)
}

/** One line for one exercise. Touch, hover or arrow keys pick a session; the numbers for it sit above the plot. */
export function ProgressChart({ exercise, inside }: { exercise: Exercise; /** Folded into another card: no heading, and it opens on the measure that counts weight and reps. */ inside?: boolean }) {
  const { unit } = useSettings()
  const points = useLiveQuery(async () => bestSets(await db.workouts.toArray(), exercise), [exercise])
  const options = measuresFor(exercise)
  const [measure, setMeasure] = useState<Measure>(options[inside ? options.length - 1 : 0]!)
  const [at, setAt] = useState<number | null>(null)
  if (!points?.length) return null
  if (points.length === 1) return <><h2>Progress</h2><p className="hint">One session so far: {setText(points[0]!)}. The graph starts with the next one.</p></>
  const values = points.map((p) => valueOf(p, measure))
  const lo = Math.min(...values), hi = Math.max(...values)
  const pad = (hi - lo) * 0.1 || Math.max(1, hi * 0.05)
  const ys = ticks(Math.max(0, lo - pad), hi + pad)
  const y0 = ys[0]!, y1 = ys.at(-1)!, x0 = points[0]!.at, x1 = points.at(-1)!.at
  const x = (t: number) => L + ((t - x0) / (x1 - x0 || 1)) * (W - L - R)
  const y = (v: number) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B)
  const cur = Math.min(at ?? points.length - 1, points.length - 1)
  const p = points[cur]!
  const find = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    setAt(points.reduce((best, q, i) => (Math.abs(x(q.at) - px) < Math.abs(x(points[best]!.at) - px) ? i : best), 0))
  }
  const label = `${NAMES[measure]} over ${points.length} sessions, from ${fmt(Math.round(values[0]!))} to ${fmt(Math.round(values.at(-1)!))}. Every session is listed under History.`
  return (
    <>
      {!inside && <h2>Progress</h2>}
      {options.length > 1 && <Choice label="Measure" options={options.map((m) => [m, NAMES[m]] as const)} value={measure} onChange={(m) => setMeasure(m)} />}
      <figure className="plot">
        <figcaption><b className="num">{fmt(measure === 'max' ? Math.round(values[cur]!) : values[cur]!)} {measure === 'reps' ? 'reps' : unit}</b><small>{shortDate(p.at)}{measure !== 'reps' && `, best set ${setText(p)}`}</small></figcaption>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} tabIndex={0} onPointerDown={find} onPointerMove={find} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAt(null) }}
          onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (d) { e.preventDefault(); setAt(Math.max(0, Math.min(points.length - 1, cur + d))) } }}>
          {ys.map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
          <text x={L} y={H - 6}>{dayText(x0)}</text><text x={W - R} y={H - 6} textAnchor="end">{dayText(x1)}</text>
          <line className="hair" x1={x(p.at)} x2={x(p.at)} y1={T} y2={H - B} />
          <polyline points={points.map((q, i) => `${x(q.at)},${y(values[i]!)}`).join(' ')} />
          {points.length <= 16 && points.map((q, i) => <circle key={i} className="dot" cx={x(q.at)} cy={y(values[i]!)} r={2.5} />)}
          <circle className="spot" cx={x(p.at)} cy={y(values[cur]!)} r={5.5} />
        </svg>
      </figure>
      <p className="hint">{measure === 'max' ? 'Works out the most you could lift once, from your best set. It counts extra reps as progress too.' : exercise.equipment === 'assisted' ? 'Less help is harder, so down is good here.' : 'Your heaviest set each session.'} Deload weeks are left out.</p>
    </>
  )
}
const dayText = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

function Spark({ points, ex }: { points: Point[]; ex: Exercise }) {
  const m = measuresFor(ex).at(-1)!
  const v = points.map((p) => (ex.equipment === 'assisted' ? -1 : 1) * valueOf(p, m)), lo = Math.min(...v), span = Math.max(...v) - lo
  const at = (i: number) => [3 + (i / (v.length - 1)) * 58, span ? 27 - ((v[i]! - lo) / span) * 24 : 15] as const
  const end = at(v.length - 1)
  return <svg className="spark" viewBox="0 0 64 30" aria-hidden="true"><polyline points={v.map((_, i) => at(i).join(',')).join(' ')} /><circle cx={end[0]} cy={end[1]} r={2.8} /></svg>
}
const WORD = { 1: 'Up', 0: 'Level', [-1]: 'Down' } as const

export function ProgressView() {
  const map = useExercises()
  const workouts = useLiveQuery(() => db.workouts.toArray(), [])
  if (!map || !workouts) return null
  const ids = [...new Set(workouts.flatMap((w) => w.entries.map((e) => e.exerciseId)))]
  const lifts = ids.flatMap((id) => { const ex = map.get(id); const points = ex ? bestSets(workouts, ex) : []; return ex && points.length ? [{ ex, points, dir: trend(points, ex) }] : [] })
    .sort((a, b) => b.points.at(-1)!.at - a.points.at(-1)!.at || a.ex.name.localeCompare(b.ex.name))
  const lines = lifts.filter((l) => l.points.length > 1)
  const up = lines.filter((l) => l.dir > 0).length
  return (
    <main>
      <header className="top"><IconButton icon="back" label="Back" onClick={() => history.back()} /><h1>Progress</h1></header>
      {!lifts.length ? <p className="empty">Finish a few workouts and every lift gets a line here.</p>
        : <p className="pad lead">{lines.length ? <><b className="num">{up} of {lines.length}</b> {lines.length === 1 ? 'lift is' : 'lifts are'} up since you first logged {lines.length === 1 ? 'it' : 'them'} here, counting weight and reps.</> : 'Lines start once you log a lift twice.'}</p>}
      <ul className="rows">{lifts.map(({ ex, points, dir }) => <li key={ex.id}><button type="button" className="row" onClick={() => go(`exercise-${ex.id}`)}>
        <span className="grow"><b>{ex.name}</b><small className="num">{setText(points[0]!)}{points.length > 1 && ` to ${setText(points.at(-1)!)}`}</small></span>
        {points.length > 1 && <span className="move"><Spark points={points} ex={ex} /><small>{WORD[dir]}</small></span>}</button></li>)}</ul>
    </main>
  )
}
