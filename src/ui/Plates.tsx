import { useState } from 'react'
import type { Exercise } from '../domain/types'
import { BARS, MOST_PLATES, PLATES, barFor, platesFor, totalOf } from '../domain/plates'
import { saveExercise } from '../data/actions'
import { Choice, Sheet, fmt } from './common'

/** What was last put on here, so opening it again carries on instead of starting over. */
export interface Loaded { exerciseId: string; total: number; plates: number[] }

/** One tap is one plate, kept in the order it was tapped. Starts empty: a weight already in the field is only offered, never added to. */
export function PlateSheet({ ex, unit, now, loaded, onUse, onClose }: { ex: Exercise; unit: 'lb' | 'kg'; now: number | null; loaded?: Loaded; onUse(l: Loaded): void; onClose(): void }) {
  const [bar, setBar] = useState(barFor(ex, unit))
  const [plates, setPlates] = useState<number[]>(() => (loaded && loaded.exerciseId === ex.id && loaded.total === now ? loaded.plates : []))
  const machine = ex.equipment === 'machine'
  const thing = machine ? 'machine' : 'bar'
  const total = totalOf(plates, bar)
  const bars = BARS[unit].includes(bar) ? BARS[unit] : [...BARS[unit], bar].sort((a, b) => a - b)
  const offer = !plates.length && now ? platesFor(now, bar, unit, ex) : null
  const use = () => { if (bar !== barFor(ex, unit)) saveExercise({ ...ex, bar }); onUse({ exerciseId: ex.id, total, plates }); onClose() }
  return (
    <Sheet title="Add up plates" onClose={onClose} footer={<><button type="button" className="quiet" disabled={!plates.length} onClick={() => setPlates([])}>Clear</button><button type="button" className="main wide" disabled={total <= 0} onClick={use}>Use {fmt(total)} {unit}</button></>}>
      <p className="total"><b className="num">{fmt(total)}</b> {unit}</p>
      <p className="sum">{fmt(totalOf(plates, 0))} in plates{bar ? ` + ${fmt(bar)} ${thing}` : `, ${thing} not counted`}</p>
      <div className="loaded" role="group" aria-label="Plates on">
        {plates.length ? plates.map((p, i) => <button type="button" key={i} aria-label={`Take off ${p}`} style={{ height: 34 + 34 * (p / PLATES[unit][0]!) }} onClick={() => setPlates(plates.filter((_, j) => j !== i))}>{p}</button>)
          : offer?.length ? <button type="button" className="offer" onClick={() => setPlates(offer)}>Show the plates for {fmt(now)} {unit}</button> : <span>Tap every plate you put on, both sides.</span>}
      </div>
      <h3>Add a plate</h3>
      <div className="plates">{PLATES[unit].map((p) => <button type="button" key={p} aria-label={`Add ${p}`} onClick={() => plates.length < MOST_PLATES && setPlates([...plates, p])}>{p}</button>)}</div>
      <h3>{machine ? 'How much does the machine weigh when empty?' : 'How much does the bar weigh?'}</h3>
      <div className="bars"><Choice label={machine ? 'Machine weight' : 'Bar weight'} options={bars.map((b) => [b, b ? String(b) : machine ? '0' : 'None'] as const)} value={bar} onChange={(b) => setBar(Number(b))} /></div>
      <p className="hint">The app remembers this for {ex.name}.</p>
    </Sheet>
  )
}
