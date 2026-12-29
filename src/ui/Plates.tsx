import { useState } from 'react'
import type { Exercise } from '../domain/types'
import { BARS, PLATES, barFor, platesFor, totalOf } from '../domain/plates'
import { saveExercise } from '../data/actions'
import { Choice, Sheet, fmt } from './common'

/** Tap the plates on one side and the app adds up both sides and the bar. */
export function PlateSheet({ ex, unit, start, onUse, onClose }: { ex: Exercise; unit: 'lb' | 'kg'; start: number | null; onUse(total: number): void; onClose(): void }) {
  const [bar, setBar] = useState(barFor(ex, unit))
  const [side, setSide] = useState<number[]>(() => (start === null ? [] : platesFor(start, bar, unit) ?? []))
  const total = totalOf(side, bar)
  const bars = BARS[unit].includes(bar) ? BARS[unit] : [...BARS[unit], bar].sort((a, b) => a - b)
  const use = () => { if (bar !== barFor(ex, unit)) saveExercise({ ...ex, bar }); onUse(total); onClose() }
  return (
    <Sheet title="Add up plates" onClose={onClose} footer={<><button type="button" className="quiet" disabled={!side.length} onClick={() => setSide([])}>Clear</button><button type="button" className="main wide" disabled={total <= 0} onClick={use}>Use {fmt(total)} {unit}</button></>}>
      <p className="total"><b className="num">{fmt(total)}</b> {unit}</p>
      <div className="loaded" role="status" aria-label="Plates on each side">
        {side.length ? [...side].sort((a, b) => b - a).map((p, i) => <button type="button" key={i} aria-label={`Take off ${p}`} style={{ height: 34 + 34 * (p / PLATES[unit][0]!) }} onClick={() => setSide(side.filter((_, j) => j !== side.indexOf(p)))}>{p}</button>) : <span>Tap the plates on one side. Both sides are counted.</span>}
      </div>
      <h3>One side</h3>
      <div className="plates">{PLATES[unit].map((p) => <button type="button" key={p} aria-label={`Add ${p} to each side`} onClick={() => side.length < 14 && setSide([...side, p])}>{p}</button>)}</div>
      <h3>{ex.equipment === 'machine' ? 'Empty machine' : 'Bar'}</h3>
      <Choice label="Bar weight" options={bars.map((b) => [b, b ? String(b) : 'None'] as const)} value={bar} onChange={(b) => setBar(Number(b))} />
      <p className="hint">The app remembers this for {ex.name}.</p>
    </Sheet>
  )
}
